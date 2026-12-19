# aws-cost-lint-mcp

> **[Try Free Online AWS Terraform Cost Checker (Zero Install)](https://qordjr2037-ctrl.github.io/aws-cost-lint-mcp/)** — paste any `.tf` file in your browser for instant 12-rule FinOps waste checks (`gp2→gp3`, Graviton, NAT GW, idle EIPs), or [get a 1-click free CloudSaver audit](https://4eok.185.8.106.224.sslip.io/h/L110?utm_source=github-readme).

Zero-dependency local **Model Context Protocol (MCP)** server & CLI that audits AWS Terraform IaC (`aws-cost`, `terraform-cost`, `cost-lint`) for **12 high-impact FinOps cloud cost waste anti-patterns** — right inside Claude Desktop, Cursor, Windsurf, or CI.

## What It Catches (12 FinOps Rules)

| Rule | Severity | Anti-Pattern | Est. Savings |
|---|---|---|---|
| `COST-001` | HIGH | EBS `gp2` volume instead of `gp3` | ~20% |
| `COST-002` | HIGH | Legacy/x86 EC2 (`t2/m4/c4/r4/m5`) without Graviton | 20-40% |
| `COST-003` | HIGH | RDS `gp2` storage or legacy x86 instance class | ~20% |
| `COST-004` | MEDIUM | S3 bucket missing lifecycle / Intelligent-Tiering | ~35% |
| `COST-005` | MEDIUM | CloudWatch Log Group with infinite retention | ~60% |
| `COST-006` | HIGH | NAT Gateway without S3/DynamoDB VPC Gateway Endpoint | ~40% |
| `COST-007` | LOW | Idle unattached Elastic IP | 100% |
| `COST-008` | MEDIUM | Lambda missing `arm64` (Graviton2) | ~20% |
| `COST-009` | MEDIUM | DynamoDB `PROVISIONED` without autoscaling | ~30% |
| `COST-010` | HIGH | EKS/ASG compute without Spot / mixed instances | ~55% |
| `COST-011` | HIGH | RDS `multi_az = true` in dev/staging/test | 50% |
| `COST-012` | LOW | RDS backup retention > 14 days in non-prod | ~30% |

## Install

### One-Click MCPB Bundle (Claude Desktop)
Download `aws-cost-lint-mcp-1.0.0.mcpb` from [GitHub Releases](https://github.com/qordjr2037-ctrl/aws-cost-lint-mcp/releases) and open it with Claude Desktop.

### Manual MCP Config (Cursor / Claude / Windsurf)
```json
{
  "mcpServers": {
    "aws-cost-lint": {
      "command": "node",
      "args": ["/path/to/aws-cost-lint-mcp/index.js"]
    }
  }
}
```

### CLI Mode
```bash
node index.js --check main.tf
```

## Automated AWS Cost PRs
Need continuous AWS waste detection + ready-to-merge Terraform savings PRs across your entire org?
-> **[CloudSaver](https://4eok.185.8.106.224.sslip.io/h/L110?utm_source=aws-cost-lint-mcp&utm_medium=readme)**

## License
MIT
