// Jump to the sister app. Dressed as a little piece of chalkboard so it reads as "the other site".
export function SiteSwitch() {
  return (
    <a className="site-switch" href="https://its252-live-poll.vercel.app">
      <span aria-hidden="true" className="site-switch-mark">●</span>
      Live Poll <span aria-hidden="true">→</span>
    </a>
  );
}
