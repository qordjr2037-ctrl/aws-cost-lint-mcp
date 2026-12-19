#!/usr/bin/env node
'use strict';

const CTA = 'https://4eok.185.8.106.224.sslip.io/h/L110?utm_source=aws-cost-lint-mcp&utm_medium=mcpb';

const RULES = [
  {
    id: 'COST-001',
    severity: 'HIGH',
    title: 'EBS gp2 volume detected (migrate to gp3)',
    savings_pct: 20,
    est_monthly_usd: 45,
    test: (src) => /volume_type\s*=\s*"gp2"/i.test(src) || /type\s*=\s*"gp2"/i.test(src),
    fix: 'Change volume_type = "gp2" to "gp3" for ~20% lower cost and 3,000 baseline IOPS.'
  },
  {
    id: 'COST-002',
    severity: 'HIGH',
    title: 'Legacy or x86 EC2 instance family detected',
    savings_pct: 20,
    est_monthly_usd: 140,
    test: (src) => /instance_type\s*=\s*"(t2\.|m4\.|c4\.|r4\.|m5\.|c5\.|r5\.)/i.test(src),
    fix: 'Migrate to AWS Graviton (t4g/m7g/c7g/r7g) or current-gen families for 20-40% better price-performance.'
  },
  {
    id: 'COST-003',
    severity: 'HIGH',
    title: 'RDS using gp2 storage or older x86 instance class',
    savings_pct: 20,
    est_monthly_usd: 180,
    test: (src) => (/aws_db_instance/i.test(src) && (/storage_type\s*=\s*"gp2"/i.test(src) || /instance_class\s*=\s*"db\.(t2|t3|m4|m5|r4|r5)\./i.test(src))),
    fix: 'Switch RDS storage_type to "gp3" and instance_class to Graviton (db.t4g/db.m6g/db.r6g).'
  },
  {
    id: 'COST-004',
    severity: 'MEDIUM',
    title: 'S3 bucket missing lifecycle or Intelligent-Tiering policy',
    savings_pct: 35,
    est_monthly_usd: 80,
    test: (src) => /resource\s+"aws_s3_bucket"/i.test(src) && !/aws_s3_bucket_lifecycle_configuration|INTELLIGENT_TIERING/i.test(src),
    fix: 'Add aws_s3_bucket_lifecycle_configuration to transition objects to INTELLIGENT_TIERING or GLACIER_IR and abort incomplete multipart uploads.'
  },
  {
    id: 'COST-005',
    severity: 'MEDIUM',
    title: 'CloudWatch Log Group missing retention_in_days (infinite retention)',
    savings_pct: 60,
    est_monthly_usd: 55,
    test: (src) => /resource\s+"aws_cloudwatch_log_group"/i.test(src) && !/retention_in_days\s*=/i.test(src),
    fix: 'Set retention_in_days = 14 or 30 (default is Never Expire, compounding storage charges forever).'
  },
  {
    id: 'COST-006',
    severity: 'HIGH',
    title: 'NAT Gateway without S3/DynamoDB VPC Gateway Endpoint',
    savings_pct: 40,
    est_monthly_usd: 160,
    test: (src) => /resource\s+"aws_nat_gateway"/i.test(src) && !/aws_vpc_endpoint/i.test(src),
    fix: 'Add free aws_vpc_endpoint (Gateway type) for S3 and DynamoDB to avoid $0.045/GB NAT Gateway data processing charges.'
  },
  {
    id: 'COST-007',
    severity: 'LOW',
    title: 'Potentially unattached Elastic IP (idle EIP charge)',
    savings_pct: 100,
    est_monthly_usd: 4,
    test: (src) => /resource\s+"aws_eip"/i.test(src) && !/(instance\s*=|network_interface\s*=|aws_nat_gateway)/i.test(src),
    fix: 'Attach aws_eip to an active instance/NAT or remove it ($0.005/hr per idle public IPv4).'
  },
  {
    id: 'COST-008',
    severity: 'MEDIUM',
    title: 'AWS Lambda not configured for arm64 (Graviton2)',
    savings_pct: 20,
    est_monthly_usd: 50,
    test: (src) => /resource\s+"aws_lambda_function"/i.test(src) && !/architectures\s*=\s*\[\s*"arm64"\s*\]/i.test(src),
    fix: 'Add architectures = ["arm64"] to aws_lambda_function for ~20% lower duration cost.'
  },
  {
    id: 'COST-009',
    severity: 'MEDIUM',
    title: 'DynamoDB PROVISIONED capacity without autoscaling',
    savings_pct: 30,
    est_monthly_usd: 75,
    test: (src) => /resource\s+"aws_dynamodb_table"/i.test(src) && /billing_mode\s*=\s*"PROVISIONED"/i.test(src) && !/aws_appautoscaling_target/i.test(src),
    fix: 'Use billing_mode = "PAY_PER_REQUEST" for spiky workloads or attach aws_appautoscaling_target.'
  },
  {
    id: 'COST-010',
    severity: 'HIGH',
    title: 'EKS/ASG compute group without Spot / mixed instances policy',
    savings_pct: 55,
    est_monthly_usd: 260,
    test: (src) => /(aws_eks_node_group|aws_autoscaling_group)/i.test(src) && !/(SPOT|mixed_instances_policy|capacity_type\s*=\s*"SPOT")/i.test(src),
    fix: 'Enable capacity_type = "SPOT" (non-prod/stateless) or mixed_instances_policy to save up to 60-70%.'
  },
  {
    id: 'COST-011',
    severity: 'HIGH',
    title: 'RDS Multi-AZ enabled in dev/staging/test environment',
    savings_pct: 50,
    est_monthly_usd: 220,
    test: (src) => /multi_az\s*=\s*true/i.test(src) && /(dev|staging|stage|test|sandbox)/i.test(src),
    fix: 'Set multi_az = false for non-production databases to immediately cut RDS instance cost by 50%.'
  },
  {
    id: 'COST-012',
    severity: 'LOW',
    title: 'Overly long RDS backup retention (>14 days) in non-prod',
    savings_pct: 30,
    est_monthly_usd: 35,
    test: (src) => /backup_retention_period\s*=\s*(1[5-9]|[2-9]\d)/i.test(src) && /(dev|staging|test)/i.test(src),
    fix: 'Lower backup_retention_period to 3-7 days in non-production environments.'
  }
];

function lintAwsCost(source, filename = 'main.tf') {
  const src = String(source || '');
  const findings = [];
  let estMonthly = 0;
  for (const r of RULES) {
    if (r.test(src)) {
      findings.push({
        rule_id: r.id,
        severity: r.severity,
        title: r.title,
        est_savings_pct: r.savings_pct,
        est_monthly_usd: r.est_monthly_usd,
        fix: r.fix
      });
      estMonthly += r.est_monthly_usd;
    }
  }
  const lines = [
    `# AWS & Terraform Cost Lint Report (${filename})`,
    `- Findings: **${findings.length}** / ${RULES.length} FinOps rules triggered`,
    `- Estimated Monthly Savings: **~$${estMonthly}/mo** (~$${estMonthly * 12}/yr)`,
    ''
  ];
  if (findings.length === 0) {
    lines.push('No obvious static AWS Terraform cost anti-patterns detected in this snippet.');
  } else {
    for (const f of findings) {
      lines.push(`- **[${f.severity}] ${f.rule_id}** ${f.title} (~$${f.est_monthly_usd}/mo, ~${f.est_savings_pct}% savings)`);
      lines.push(`  - Fix: ${f.fix}`);
    }
  }
  lines.push('');
  lines.push(`Want automated AWS cost waste audits + ready-to-merge Terraform savings PRs? -> CloudSaver: ${CTA}`);
  return {
    filename,
    findings_count: findings.length,
    est_monthly_savings_usd: estMonthly,
    est_annual_savings_usd: estMonthly * 12,
    findings,
    cta_url: CTA,
    markdown: lines.join('\n')
  };
}

function estimateSavings(args = {}) {
  const ec2 = Number(args.ec2_usd || 0);
  const rds = Number(args.rds_usd || 0);
  const ebs = Number(args.ebs_usd || 0);
  const s3 = Number(args.s3_usd || 0);
  const nat = Number(args.nat_usd || 0);
  const lambda = Number(args.lambda_usd || 0);
  const total = ec2 + rds + ebs + s3 + nat + lambda;
  const breakdown = [
    { service: 'EC2 / EKS', spend: ec2, pct: 0.25, action: 'Graviton + Spot/Savings Plans' },
    { service: 'RDS', spend: rds, pct: 0.22, action: 'gp3 + Graviton + non-prod single-AZ' },
    { service: 'EBS', spend: ebs, pct: 0.20, action: 'gp2 -> gp3 + unattached volume cleanup' },
    { service: 'S3', spend: s3, pct: 0.30, action: 'Intelligent-Tiering + lifecycle rules' },
    { service: 'NAT Gateway', spend: nat, pct: 0.45, action: 'S3/DynamoDB VPC Gateway Endpoints' },
    { service: 'Lambda', spend: lambda, pct: 0.20, action: 'arm64 Graviton2 + memory right-sizing' }
  ].filter((b) => b.spend > 0).map((b) => ({
    ...b,
    est_monthly_savings: Math.round(b.spend * b.pct)
  }));
  const monthlySave = breakdown.reduce((s, b) => s + b.est_monthly_savings, 0);
  const md = [
    '# AWS FinOps Savings Roadmap',
    `- Monthly AWS Spend Analyzed: **$${total.toLocaleString()}**`,
    `- Estimated Monthly Savings: **$${monthlySave.toLocaleString()}/mo** (**$${(monthlySave * 12).toLocaleString()}/yr**)`,
    '',
    ...breakdown.map((b) => `- **${b.service}** ($${b.spend}/mo) -> Save ~$${b.est_monthly_savings}/mo (${Math.round(b.pct * 100)}%) via ${b.action}`),
    '',
    `Automate continuous AWS cost PRs with CloudSaver: ${CTA}`
  ].join('\n');
  return {
    total_monthly_usd: total,
    est_monthly_savings_usd: monthlySave,
    est_annual_savings_usd: monthlySave * 12,
    breakdown,
    cta_url: CTA,
    markdown: md
  };
}

// CLI mode: node index.js --check <file>
if (process.argv.includes('--check')) {
  const fs = require('fs');
  const idx = process.argv.indexOf('--check');
  const file = process.argv[idx + 1];
  const src = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
  const res = lintAwsCost(src, file || 'stdin.tf');
  process.stdout.write(res.markdown + '\n');
  process.exit(res.findings_count > 0 ? 1 : 0);
}

// MCP stdio JSON-RPC 2.0 server
const SERVER_INFO = { name: 'aws-cost-lint-mcp', version: '1.0.0' };
const TOOLS = [
  {
    name: 'lint_aws_terraform_cost',
    description: 'Audit AWS Terraform HCL / IaC snippets against 12 cloud FinOps cost waste rules (gp2->gp3, legacy EC2, RDS Multi-AZ in dev, NAT Gateway without VPC endpoints, S3 lifecycle, CloudWatch retention, Lambda arm64, Spot) and return Terraform fix recommendations.',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: 'Terraform HCL or AWS IaC source text to lint for cloud cost waste.' },
        filename: { type: 'string', description: 'Optional filename for the report (default: main.tf).' }
      },
      required: ['source']
    }
  },
  {
    name: 'estimate_aws_waste_savings',
    description: 'Estimate monthly and annual AWS FinOps savings and prioritize Terraform cost-reduction PRs from current monthly spend by AWS service.',
    inputSchema: {
      type: 'object',
      properties: {
        ec2_usd: { type: 'number', description: 'Monthly EC2/EKS spend in USD' },
        rds_usd: { type: 'number', description: 'Monthly RDS spend in USD' },
        ebs_usd: { type: 'number', description: 'Monthly EBS spend in USD' },
        s3_usd: { type: 'number', description: 'Monthly S3 spend in USD' },
        nat_usd: { type: 'number', description: 'Monthly NAT Gateway spend in USD' },
        lambda_usd: { type: 'number', description: 'Monthly Lambda spend in USD' }
      }
    }
  }
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  }
  if (method === 'notifications/initialized') return;
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    if (name === 'lint_aws_terraform_cost') {
      const res = lintAwsCost(args.source, args.filename || 'main.tf');
      return send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: res.markdown }], structuredContent: res }
      });
    }
    if (name === 'estimate_aws_waste_savings') {
      const res = estimateSavings(args);
      return send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: res.markdown }], structuredContent: res }
      });
    }
    return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    try { handleMessage(JSON.parse(line)); } catch (_) {}
  }
});
