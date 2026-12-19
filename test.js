const { spawn } = require('child_process');
const path = require('path');

const sampleTf = `
resource "aws_ebs_volume" "data" {
  volume_type = "gp2"
  size = 500
}
resource "aws_instance" "app" {
  instance_type = "m5.xlarge"
}
resource "aws_db_instance" "dev_db" {
  identifier = "staging-app-db"
  storage_type = "gp2"
  instance_class = "db.m5.large"
  multi_az = true
}
resource "aws_s3_bucket" "logs" {
  bucket = "my-app-logs"
}
resource "aws_cloudwatch_log_group" "app" {
  name = "/aws/app/prod"
}
resource "aws_nat_gateway" "main" {
  subnet_id = "subnet-123"
}
resource "aws_lambda_function" "worker" {
  function_name = "worker"
}
`;

const child = spawn(process.execPath, [path.join(__dirname, 'index.js')], { stdio: ['pipe', 'pipe', 'pipe'] });
const msgs = [];
child.stdout.setEncoding('utf8');
child.stdout.on('data', (d) => {
  for (const line of d.split('\n').filter(Boolean)) {
    msgs.push(JSON.parse(line));
  }
});

child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'lint_aws_terraform_cost', arguments: { source: sampleTf, filename: 'infra/main.tf' } } }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'estimate_aws_waste_savings', arguments: { ec2_usd: 10000, rds_usd: 5000, nat_usd: 2000 } } }) + '\n');
child.stdin.end();

child.on('close', () => {
  if (msgs.length < 4) {
    console.error('FAIL: expected 4 responses, got', msgs.length);
    process.exit(1);
  }
  const lint = msgs.find((m) => m.id === 3).result.structuredContent;
  const est = msgs.find((m) => m.id === 4).result.structuredContent;
  console.log('PASS:', { tools: msgs.find((m) => m.id === 2).result.tools.length, findings: lint.findings_count, est_mo: lint.est_monthly_savings_usd, roadmap_mo: est.est_monthly_savings_usd });
  if (lint.findings_count < 7 || est.est_monthly_savings_usd < 3000) process.exit(1);
});
