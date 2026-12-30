let current;
async function open(action, query) {
  query = { ...query, brain: brainId || query.brain || args.brain };
  const content = await tool(action, query);
  current = { action, query };
  show(content);
}
const asked = () => ({
  action: args.id ? "open" : args.from ? "related" : "search",
  query: args,
});
function show(content) {
  const q = input("Search sources", current?.query.query ?? "");
  const search = () => open("search", { query: q.value, history: true });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) run(search);
  });
  draw(
    row(
      q,
      button("Search", search, "main"),
      button("Related", () => open("related", { from: q.value })),
    ),
    answer(content, /\b[scek]_[a-f0-9]{16}(?:#\d+)?\b/g, (id) => [
      link("Open", id, () => open("open", { id })),
      ...(id.startsWith("e_") ? [link("Related", id, () => open("related", { from: id }))] : []),
    ]),
  );
  say("Shared evidence · Verify the source before relying on it.");
  if (current?.action === "open")
    context({ product: "brain", brain: brainId, id: current.query.id });
}
boot(
  (content) => {
    current = asked();
    show(content);
  },
  () => {
    const { action, query } = current ?? asked();
    return open(action, query);
  },
  () => show(""),
);
