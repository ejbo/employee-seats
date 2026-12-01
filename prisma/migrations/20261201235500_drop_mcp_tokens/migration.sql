-- MCP access is configured in code now (MCP_CREDENTIALS, `pnpm mcp:token`): the token table goes away.
-- DropForeignKey
ALTER TABLE "McpToken" DROP CONSTRAINT "McpToken_userId_fkey";

-- DropTable
DROP TABLE "McpToken";
