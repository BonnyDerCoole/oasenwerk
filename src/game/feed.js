// Meldungen für Toasts und Sound (nicht Teil des Spielstands)

export function pushFeed(state, entry) {
  if (!Array.isArray(state.feed)) state.feed = [];
  state.feed.push({
    title: entry.title ?? '',
    text: entry.text ?? '',
    tone: entry.tone ?? 'info',
    kind: entry.kind ?? 'info',
    icon: entry.icon ?? null,
    at: state.time?.total ?? 0,
  });
  if (state.feed.length > 40) state.feed.splice(0, state.feed.length - 40);
}
