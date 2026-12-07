import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import {
  buildJustificationSaveRequestBody,
  MISSING_IDENTITY_SAVE_MESSAGE,
  parseClientUserIdentity,
} from '../src/utils/justificationIdentity';
import {
  buildUpdatedJustificationPayload,
  flattenJustificationSnapshot,
  MAX_AUDIT_IDENTITY_LEN,
  MAX_VISITOR_ID_LEN,
  parseIncomingUserIdentity,
  resolveJustificationAuditContext,
  sanitizeVisitorId,
  UNIDENTIFIED_USER_LABEL,
} from '../server/justificationAudit';

function makeReq(headers: Record<string, string | string[] | undefined> = {}): Pick<Request, 'headers'> {
  return { headers };
}

const SAMPLE_JUSTIFICATIONS = {
  momImpacts: [{ id: 'mom-1', name: 'Desvio MoM', value: 12500.5, justification: 'Reajuste contratual' }],
  vsOrcadoImpacts: [{ id: 'orc-1', name: 'Desvio Orçado', value: -4200, justification: 'Postergação de escopo' }],
  ytdImpacts: [{ id: 'ytd-1', name: 'Desvio YTD', value: 8300.5, justification: 'Acúmulo trimestral' }],
};

test('1. Usuário identificado é registrado corretamente em UPDATED_BY, periodMetadata e payload', async () => {
  const clientBuild = buildJustificationSaveRequestBody({
    companyId: 'nio',
    period: '2026/11',
    row: { id: 'row-nio-1', n3: 'Manutenção de Rede' },
    justifications: SAMPLE_JUSTIFICATIONS,
    rawUserIdentity: 'phelippe.silva@vtal.com',
    visitorId: 'pv_abc123',
  });

  assert.equal(clientBuild.ok, true);
  if (!clientBuild.ok) return;

  assert.equal(clientBuild.body.user, 'phelippe.silva@vtal.com');
  assert.equal(clientBuild.body.visitorId, 'pv_abc123');

  const audit = await resolveJustificationAuditContext({
    req: makeReq(),
    bodyUser: clientBuild.body.user,
    bodyVisitorId: clientBuild.body.visitorId,
  });

  assert.equal(audit.updatedBy, 'phelippe.silva@vtal.com');
  assert.equal(audit.visitorId, 'pv_abc123');
  assert.equal(audit.identitySource, 'app_login');

  const payload = buildUpdatedJustificationPayload({
    existingPayload: {},
    cleanCompany: 'nio',
    period: '2026/11',
    row: {
      id: 'row-nio-1',
      n3: 'Manutenção de Rede',
      diretoria: 'Operações',
      area: 'Campo',
      n1: 'OPEX',
      n2: 'Infra',
      responsavel: 'Maria',
    },
    justifications: SAMPLE_JUSTIFICATIONS,
    updatedAt: '2026-12-07T10:00:00.000Z',
    audit,
  });

  assert.equal(payload.updatedBy, 'phelippe.silva@vtal.com');
  const periodMeta = (payload.periodMetadata as Record<string, Record<string, unknown>>)['2026/11'];
  assert.equal(periodMeta.updatedBy, 'phelippe.silva@vtal.com');

  const bqRows = flattenJustificationSnapshot(
    'nio',
    'justificativas/nio/manutencao-de-rede/abcd1234.json',
    payload,
    '2026/11'
  );
  assert.equal(bqRows.length, 3);
  for (const bqRow of bqRows) {
    assert.equal(bqRow.UPDATED_BY, 'phelippe.silva@vtal.com');
    assert.equal(bqRow.UPDATED_AT, '2026-12-07T10:00:00.000Z');
    assert.equal(bqRow.ROW_ID, 'row-nio-1');
    assert.equal(bqRow.OBJECT_PATH, 'justificativas/nio/manutencao-de-rede/abcd1234.json');
    assert.ok(typeof bqRow.SNAPSHOT_ID === 'string' && bqRow.SNAPSHOT_ID.length === 64);
  }
});

test('2. Nome e e-mail estruturados são preservados sem gerar [object Object]', async () => {
  const structuredInput = { name: 'Ana Paula Costa', email: 'ana.costa@vtal.com' };
  const clientParsed = parseClientUserIdentity(structuredInput);

  assert.equal(clientParsed.isIdentified, true);
  assert.equal(clientParsed.auditIdentifier, 'ana.costa@vtal.com');
  assert.deepEqual(clientParsed.requestUserPayload, {
    name: 'Ana Paula Costa',
    email: 'ana.costa@vtal.com',
  });
  assert.notEqual(String(clientParsed.auditIdentifier), '[object Object]');

  // Também aceita JSON serializado salvo no storage
  const jsonParsed = parseClientUserIdentity(JSON.stringify(structuredInput));
  assert.equal(jsonParsed.isIdentified, true);
  assert.equal(jsonParsed.auditIdentifier, 'ana.costa@vtal.com');
  assert.equal(jsonParsed.name, 'Ana Paula Costa');

  // Rejeita literal "[object Object]"
  const corruptedParsed = parseClientUserIdentity('[object Object]');
  assert.equal(corruptedParsed.isIdentified, false);

  const serverParsed = parseIncomingUserIdentity(clientParsed.requestUserPayload);
  assert.ok(serverParsed);
  assert.equal(serverParsed.auditIdentifier, 'ana.costa@vtal.com');
  assert.equal(serverParsed.name, 'Ana Paula Costa');
  assert.equal(serverParsed.email, 'ana.costa@vtal.com');

  const audit = await resolveJustificationAuditContext({
    req: makeReq(),
    bodyUser: clientParsed.requestUserPayload,
    bodyVisitorId: 'pv_struct_1',
  });
  assert.equal(audit.updatedBy, 'ana.costa@vtal.com');
  assert.equal(audit.updatedByName, 'Ana Paula Costa');
  assert.equal(audit.updatedByEmail, 'ana.costa@vtal.com');
});

test('3. Ausência de usuário bloqueia envio silencioso no frontend e registra Usuário não identificado no backend sem inventar dados', async () => {
  for (const emptyCandidate of ['', '   ', null, undefined, '[object Object]', 'Usuário da aplicação', {}]) {
    const clientBuild = buildJustificationSaveRequestBody({
      companyId: 'vtal',
      period: '2026/11',
      row: { id: 'row-vtal-1', n3: 'Energia' },
      justifications: SAMPLE_JUSTIFICATIONS,
      rawUserIdentity: emptyCandidate,
      visitorId: 'pv_anon',
    });
    assert.equal(clientBuild.ok, false);
    if (!clientBuild.ok) {
      assert.equal(clientBuild.errorMessage, MISSING_IDENTITY_SAVE_MESSAGE);
    }

    const audit = await resolveJustificationAuditContext({
      req: makeReq(),
      bodyUser: emptyCandidate,
      bodyVisitorId: 'pv_anon',
    });
    assert.equal(audit.updatedBy, UNIDENTIFIED_USER_LABEL);
    assert.equal(audit.identitySource, 'unidentified');
    assert.equal(audit.updatedByEmail, undefined);
    assert.equal(audit.updatedByName, undefined);
    assert.notEqual(audit.updatedBy, 'Usuário da aplicação');
    assert.notEqual(audit.updatedBy, '[object Object]');
  }
});

test('4. Higienização remove caracteres de controle e limita tamanho dos campos', async () => {
  const longEmail = `${'a'.repeat(150)}@vtal.com`;
  const dirtyUser = {
    name: `João\u0000\u0007\n\r\t   Silva ${'x'.repeat(160)}`,
    email: `\u001b[31mjoao.silva\u0008@vtal.com`,
  };
  const dirtyVisitor = `pv_test\u0000\u001f_12345_${'z'.repeat(100)}`;

  const parsedLong = parseIncomingUserIdentity(longEmail);
  assert.ok(parsedLong);
  assert.equal(parsedLong.auditIdentifier.length, MAX_AUDIT_IDENTITY_LEN);

  const cleanVisitor = sanitizeVisitorId(dirtyVisitor);
  assert.ok(cleanVisitor);
  assert.equal(cleanVisitor.length, MAX_VISITOR_ID_LEN);
  assert.equal(/[\u0000-\u001F\u007F]/.test(cleanVisitor), false);

  const audit = await resolveJustificationAuditContext({
    req: makeReq(),
    bodyUser: dirtyUser,
    bodyVisitorId: dirtyVisitor,
  });

  assert.equal(/[\u0000-\u001F\u007F]/.test(audit.updatedBy), false);
  assert.ok(audit.updatedBy.length <= MAX_AUDIT_IDENTITY_LEN);
  assert.ok((audit.updatedByName || '').length <= MAX_AUDIT_IDENTITY_LEN);
  assert.equal(/[\u0000-\u001F\u007F]/.test(audit.updatedByName || ''), false);
});

test('5. Prioriza cabeçalho IAP confiável e ignora cabeçalhos comuns forjáveis pelo navegador', async () => {
  // 5a. Cabeçalhos comuns forjáveis pelo navegador devem ser ignorados mesmo se body.user estiver vazio ou preenchido
  const spoofedReq = makeReq({
    'x-user-email': 'hacker@evil.com',
    'x-forwarded-email': 'ceo@vtal.com',
    'x-forwarded-user': 'admin',
    'x-auth-request-email': 'finance@vtal.com',
    'remote-user': 'root',
    'x-goog-authenticated-user-email': 'accounts.google.com:nao.confiavel.sem.iap@vtal.com',
  });

  const auditNoIapTrust = await resolveJustificationAuditContext({
    req: spoofedReq,
    bodyUser: 'usuario.real@vtal.com',
    bodyVisitorId: 'pv_1',
    trustIapHeaders: false,
  });
  assert.equal(auditNoIapTrust.updatedBy, 'usuario.real@vtal.com');
  assert.equal(auditNoIapTrust.identitySource, 'app_login');

  // 5b. Cabeçalho IAP verificado via JWT assertion tem prioridade sobre body.user
  const auditIapJwt = await resolveJustificationAuditContext({
    req: makeReq({
      'x-goog-iap-jwt-assertion': 'fake.jwt.assertion',
      'x-user-email': 'forjado@vtal.com',
    }),
    bodyUser: 'login.secundario@vtal.com',
    bodyVisitorId: 'pv_2',
    verifyIapJwt: async () => ({
      email: 'iap.verificado@vtal.com',
      name: 'Usuário IAP',
    }),
  });
  assert.equal(auditIapJwt.updatedBy, 'iap.verificado@vtal.com');
  assert.equal(auditIapJwt.updatedByName, 'Usuário IAP');
  assert.equal(auditIapJwt.identitySource, 'iap_jwt');

  // 5c. Cabeçalho x-goog-authenticated-user-email quando TRUST_IAP_HEADERS está ativo tem prioridade sobre body.user
  const auditTrustedIapHeader = await resolveJustificationAuditContext({
    req: makeReq({
      'x-goog-authenticated-user-email': 'accounts.google.com:sso.corporativo@vtal.com',
      'x-user-email': 'forjado@vtal.com',
    }),
    bodyUser: 'login.secundario@vtal.com',
    bodyVisitorId: 'pv_3',
    trustIapHeaders: true,
  });
  assert.equal(auditTrustedIapHeader.updatedBy, 'sso.corporativo@vtal.com');
  assert.equal(auditTrustedIapHeader.identitySource, 'iap_header');

  // 5d. JWT IAP inválido não é aceito e cai no login da aplicação
  const auditInvalidJwt = await resolveJustificationAuditContext({
    req: makeReq({
      'x-goog-iap-jwt-assertion': 'invalid.jwt.token',
    }),
    bodyUser: 'login.aplicacao@vtal.com',
    bodyVisitorId: 'pv_4',
    verifyIapJwt: async () => {
      throw new Error('Assinatura inválida');
    },
  });
  assert.equal(auditInvalidJwt.updatedBy, 'login.aplicacao@vtal.com');
  assert.equal(auditInvalidJwt.identitySource, 'app_login');
});

test('6. Preserva visitorId nos metadados e mantém compatibilidade com registros históricos', async () => {
  // Arquivo legado (schema v1 com `period` + `justifications` na raiz, sem `periods` nem `periodMetadata`)
  const legacyExistingPayload: Record<string, unknown> = {
    companyId: 'tecto',
    rowId: 'row-legacy-1',
    period: '2026/9',
    justifications: {
      momImpacts: [{ id: 'hist-1', name: 'Histórico Set', value: 500, justification: 'Legado Set' }],
      vsOrcadoImpacts: [],
      ytdImpacts: [],
    },
    updatedAt: '2026-10-05T12:00:00.000Z',
    updatedBy: 'antigo.analista@vtal.com',
  };

  const audit = await resolveJustificationAuditContext({
    req: makeReq(),
    bodyUser: { name: 'Novo Analista', email: 'novo.analista@vtal.com' },
    bodyVisitorId: 'pv_visitor_999',
  });

  const updated = buildUpdatedJustificationPayload({
    existingPayload: legacyExistingPayload,
    cleanCompany: 'tecto',
    period: '2026/11',
    row: { id: 'row-legacy-1', n3: 'Energia DC' },
    justifications: SAMPLE_JUSTIFICATIONS,
    updatedAt: '2026-12-07T15:00:00.000Z',
    audit,
  });

  // Preserva o histórico legado migrado para periods['2026/9']
  const periods = updated.periods as Record<string, unknown>;
  assert.ok(periods['2026/9']);
  assert.ok(periods['2026/11']);

  // Preserva visitorId tanto em periodMetadata[period] quanto no payload e auditMetadata
  const periodMetaNov = (updated.periodMetadata as Record<string, Record<string, unknown>>)['2026/11'];
  assert.equal(periodMetaNov.visitorId, 'pv_visitor_999');
  assert.equal(periodMetaNov.updatedBy, 'novo.analista@vtal.com');
  assert.equal(updated.visitorId, 'pv_visitor_999');
  assert.equal((updated.auditMetadata as Record<string, unknown>).visitorId, 'pv_visitor_999');

  // Snapshot histórico antigo continua compatível no achatamento BigQuery
  const legacySnapshotRows = flattenJustificationSnapshot(
    'tecto',
    'justificativas/tecto/energia-dc/legacy.json',
    {
      ...updated,
      periodMetadata: {
        '2026/9': { updatedAt: '2026-10-05T12:00:00.000Z', updatedBy: 'antigo.analista@vtal.com' },
        ...(updated.periodMetadata as Record<string, unknown>),
      },
    },
    '2026/9'
  );
  assert.equal(legacySnapshotRows.length, 1);
  assert.equal(legacySnapshotRows[0].UPDATED_BY, 'antigo.analista@vtal.com');
  assert.equal(legacySnapshotRows[0].EMPRESA, 'Tecto');
});

test('7. Funcionamento preservado para NIO, V.tal e Tecto', async () => {
  const companies = [
    { id: 'nio', expectedEmpresa: 'NIO' },
    { id: 'vtal', expectedEmpresa: 'V.tal' },
    { id: 'tecto', expectedEmpresa: 'Tecto' },
  ] as const;

  for (const company of companies) {
    const reqBody = buildJustificationSaveRequestBody({
      companyId: company.id,
      period: '2026/11',
      row: { id: `row-${company.id}`, n3: 'Custos Operacionais' },
      justifications: SAMPLE_JUSTIFICATIONS,
      rawUserIdentity: `${company.id}.user@vtal.com`,
      visitorId: `pv_${company.id}`,
    });
    assert.equal(reqBody.ok, true);
    if (!reqBody.ok) continue;

    const audit = await resolveJustificationAuditContext({
      req: makeReq(),
      bodyUser: reqBody.body.user,
      bodyVisitorId: reqBody.body.visitorId,
    });

    const payload = buildUpdatedJustificationPayload({
      existingPayload: {},
      cleanCompany: company.id,
      period: '2026/11',
      row: { id: `row-${company.id}`, n3: 'Custos Operacionais' },
      justifications: SAMPLE_JUSTIFICATIONS,
      updatedAt: '2026-12-07T16:00:00.000Z',
      audit,
    });

    const rows = flattenJustificationSnapshot(
      company.id,
      `justificativas/${company.id}/custos-operacionais/hash.json`,
      payload,
      '2026/11'
    );

    assert.equal(rows.length, 3);
    assert.equal(rows[0].COMPANY_ID, company.id);
    assert.equal(rows[0].EMPRESA, company.expectedEmpresa);
    assert.equal(rows[0].UPDATED_BY, `${company.id}.user@vtal.com`);
    assert.equal(rows[0].PERIODO, '2026/11');
  }
});
