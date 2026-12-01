import ThreadCanvas from './threads/ThreadCanvas';
import { createTreeScene } from './threads/treeScene';
import './HeroTreeArt.css';

/**
 * Bond slide art — "Итгэлийн мод": roots of investor trust, one trunk, a crown of
 * returns that loosens into a coupon ring and regrows. Decorative only.
 */
export default function HeroTreeArt({ playing = true }) {
  return (
    <div className="sc-tree-art" aria-hidden="true">
      <ThreadCanvas className="sc-tree-art__canvas" createScene={createTreeScene} playing={playing} />
    </div>
  );
}
