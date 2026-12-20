import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { zoomTransform, type ZoomTransform } from 'd3-zoom';
import type { World } from '../../world/world';
import { loadSprites, type SpriteName } from '../art/sprites';
import { paintStatic, provinceBoxes, type PaintEnv, type StaticSpec } from './staticLayer';

export interface StaticCanvasHandle {
  /** the zoom moved: scale and shift the finished canvas to match (cheap), and paint it again when the view has settled */
  follow(t: ZoomTransform): void;
}

const DECOR: SpriteName[] = ['forest', 'mountains', 'hills'];
/** the canvas is painted again this long after the last pan or zoom event */
const SETTLE_MS = 140;
/** it reaches this much of the screen's short side beyond each edge, so a pan does not show bare sea at once */
const MARGIN = 0.3;

interface Drawn {
  /** css px per km, and the map origin's place on the screen (without the margin), when it was painted */
  scale: number;
  bx: number;
  by: number;
  margin: number;
}

/**
 * The still map (sea, land, lines, terrain decoration) on one canvas under the live SVG. It is painted from the spec when that changes,
 * and again once a gesture has settled; in between a pan or zoom only sets the canvas' CSS transform, so a frame costs the browser
 * a composited move, however many provinces there are.
 */
export const StaticCanvas = forwardRef<StaticCanvasHandle, {
  world: World;
  spec: StaticSpec;
  provincePaths: string[];
  nationPaths: string[];
  landPath: string;
  /** css background while the canvas is still blank or short of the screen's edge */
  background?: string;
  viewBox: number[];
  /** the svg the map is drawn under: the canvas takes its size and its zoom */
  svg: SVGSVGElement | null;
  /** the svg's size, kept up to date by the map (reading it here on every zoom frame would force a layout) */
  size: { current: { w: number; h: number } };
  /** changes when the svg's size does */
  sizeKey: string;
}>(function StaticCanvas({ world, spec, provincePaths, nationPaths, landPath, background, viewBox, svg, size, sizeKey }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<Drawn | null>(null);
  const timer = useRef(0);
  const latest = useRef({ spec, svg, viewBox });
  latest.current = { spec, svg, viewBox };
  const sprites = useRef<PaintEnv['sprites']>({ 128: new Map(), 256: new Map() });
  const paths = useRef<PaintEnv['paths'] | null>(null);

  // the shapes as canvas paths: made once per world and again when a conquest moves a nation's outline
  useEffect(() => {
    paths.current = {
      provinces: provincePaths.map((d) => new Path2D(d)),
      nations: nationPaths.map((d) => new Path2D(d)),
      land: new Path2D(landPath),
      boxes: provinceBoxes(world),
    };
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, provincePaths, nationPaths, landPath]);

  // the decoration sprites, decoded once
  useEffect(() => {
    let live = true;
    void Promise.all([loadSprites(DECOR, 128), loadSprites(DECOR, 256)])
      .then(([a, b]) => {
        if (!live) return;
        sprites.current = { 128: a, 256: b };
        paint();
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const geometry = () => {
    const { svg, viewBox: vb } = latest.current;
    if (!svg) return null;
    const { w, h } = size.current;
    if (w < 2 || h < 2) return null;
    const s0 = Math.min(w / vb[2], h / vb[3]);
    const t = zoomTransform(svg);
    return { w, h, s: s0 * t.k, bx: s0 * (t.x - vb[0]) + (w - vb[2] * s0) / 2, by: s0 * (t.y - vb[1]) + (h - vb[3] * s0) / 2 };
  };

  function paint() {
    const canvas = canvasRef.current;
    const g = geometry();
    if (!canvas || !g || !paths.current) return;
    const margin = Math.round(Math.min(g.w, g.h) * MARGIN);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(g.w + 2 * margin), h = Math.round(g.h + 2 * margin);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    canvas.style.left = `${-margin}px`;
    canvas.style.top = `${-margin}px`;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.style.transform = '';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paintStatic(ctx, latest.current.spec, { width: w, height: h, dpr, scale: g.s, originX: g.bx + margin, originY: g.by + margin, paths: paths.current, sprites: sprites.current });
    drawn.current = { scale: g.s, bx: g.bx, by: g.by, margin };
  }

  useImperativeHandle(ref, () => ({
    follow() {
      const canvas = canvasRef.current, d = drawn.current, g = geometry();
      if (!canvas || !d || !g) return;
      const r = g.s / d.scale;
      const ex = g.bx - r * d.bx + d.margin * (1 - r), ey = g.by - r * d.by + d.margin * (1 - r);
      canvas.style.transform = `translate(${ex}px, ${ey}px) scale(${r})`;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(paint, SETTLE_MS);
    },
  }));

  // a new spec (a conquest, another mode) or a new size: paint at once
  useEffect(() => {
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, sizeKey, svg]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute" style={{ left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform', background }} />;
});
