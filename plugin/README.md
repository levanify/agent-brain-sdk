# Agent Brain plugin

Two skills for any agent: `ask-brain` answers questions from your team's shared brains with sources, and
`feed-brain` gathers what your feeding rules ask for and gives it to a brain. You need a running
agent-brain server.

- Claude Code: set `AGENT_BRAIN_URL` before starting it. The plugin connects, and you sign in with `/mcp`.
- Codex: `codex mcp add brain --url $AGENT_BRAIN_URL/mcp`
- Antigravity: `agy mcp add -t http brain $AGENT_BRAIN_URL/mcp`

If the server is yours alone and has an owner key, there is nothing to sign in to. Connect with the command that
`agent-brain connect` prints, which has a key in it. The plugin then only adds the skills.

Privacy: the plugin talks only to the server you name. What is fed to a brain can be read by everyone it is shared with.
