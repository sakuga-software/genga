/** Embedded mode: runs the migrations at start, and logs the setup link of the first admin. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { embeddedGenga } = await import('./lib/genga');
  await embeddedGenga()
    ?.ready()
    .catch((error: unknown) => console.error('[genga] Start failed:', error));
}
