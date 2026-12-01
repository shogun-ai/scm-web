import ThreadCanvas from './threads/ThreadCanvas';
import { createSpiralScene } from './threads/spiralScene';
import './HeroLineArt.css';

/**
 * Home hero art — "Итгэлийн эргэлт" (the compounding cycle): threads of trust wind into a
 * wide rising helix that keeps turning. Decorative only.
 */
export default function HeroLineArt({ playing = true }) {
  return (
    <div className="sc-line-art" aria-hidden="true">
      <div className="sc-line-art__ground" />
      <ThreadCanvas className="sc-line-art__canvas" createScene={createSpiralScene} playing={playing} />
    </div>
  );
}
