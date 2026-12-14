import m from 'mithril';

/**
 * A page whose body is its own chunk: the explanation page and the model page
 * (with the model packs' data) are downloaded only by someone who follows
 * "למה?", never with the lesson. Until the chunk lands the caller's fallback is
 * drawn; a failed fetch is logged and tried again on the next draw.
 */
export function lazyPage<Attrs extends object>(
	name: string,
	load: () => Promise<m.ComponentTypes<Attrs>>,
	fallback: () => m.Children,
): m.Component<Attrs> {
	let body: m.ComponentTypes<Attrs> | null = null;
	let loading = false;

	return {
		view({ attrs }) {
			if (body) return m(body, attrs as Attrs & m.Attributes);
			if (!loading) {
				loading = true;
				load()
					.then((component) => {
						body = component;
					})
					.catch((error: unknown) => {
						console.error(`[estimate] loading the ${name} page failed:`, error);
					})
					.finally(() => {
						loading = false;
						m.redraw();
					});
			}

			return fallback();
		},
	};
}
