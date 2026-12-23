# Agent Brain plugin

Two skills for any agent: `ask-brain` answers questions from your team's shared brain with sources, and
`feed-brain` gathers what your feeding rules ask for and gives it to the brain. You need a running
agent-brain server and a key of your own from one of the brain's owners.

- Claude Code: set `AGENT_BRAIN_URL` and `AGENT_BRAIN_KEY` before starting it. The plugin connects by itself.
- Codex: `codex mcp add brain --url $AGENT_BRAIN_URL/mcp --bearer-token-env-var AGENT_BRAIN_KEY`
- Antigravity: `agy mcp add -t http --header "Authorization: Bearer $AGENT_BRAIN_KEY" brain $AGENT_BRAIN_URL/mcp`

Privacy: the plugin talks only to the server you name. What is fed there can be read by everyone in that brain.
