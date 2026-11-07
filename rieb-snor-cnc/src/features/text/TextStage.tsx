import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { Icon } from '../../components/icons';
import { useStore } from '../../stores/store';
import type { Polygon } from '../../types/geometry';
import { batchStore, glyphOf, ratioKey, typedViews, type BatchState, type RowResult, type RowView } from './batch-store';
import { SMALL_PIECE_MM } from './geometry';
import type { TextAlign } from './presets';
import { textStore } from './text-store';

const ringD = (r: Polygon) => 'M' + r.map(p => `${p[0]} ${p[1]}`).join('L') + 'z';
type Box = { x: number; y: number; w: number; h: number };

/** One row's place on the stage; rows are stacked from the top. Live rows are estimates, like their sizes. */
interface PlacedRow { v: RowView; top: number; height: number; fontSize: number | null; baseline: number; lines: string[]; lineStep: number }

function stackRows(views: RowView[], ratios: BatchState['ratios']): PlacedRow[] {
  // Rows leave room for the width mark above them, which is drawn at a fixed size on screen.
  const maxRef = Math.max(0, ...views.map(v => v.preset?.refHeight ?? 0));
  const tracedW = Math.max(0, ...views.map(v => v.result?.summary.width ?? 0));
  const tracedH = views.reduce((n, v) => n + (v.result?.summary.height ?? 0), 0);
  const gap = Math.max(maxRef * 0.5, Math.max(tracedW, tracedH) * 0.07);
  let top = 0;
  return views.map(v => {
    const { preset, font, result } = v;
    const ratio = preset && font ? ratios[ratioKey(font.id, glyphOf(preset))] : undefined;
    const fontSize = !result && preset && typeof ratio === 'number' ? preset.refHeight / ratio : null;
    const lines = v.row.text.split(/\r?\n/);
    const lineStep = fontSize && preset ? fontSize * 1.9 + preset.lineGap : 0;
    const height = result ? result.summary.height : fontSize ? fontSize * 1.7 + (lines.length - 1) * lineStep : preset?.refHeight ?? 100;
    const placed = { v, top, height, fontSize, baseline: top + (fontSize ?? 0) * 1.1, lines, lineStep };
    top += height + gap;
    return placed;
  });
}

/** Traced rows sit where their alignment puts them around the middle line, like live text anchored there. */
const leftOf = (r: RowResult, align: TextAlign) =>
  (align === 'left' ? 0 : align === 'right' ? -r.summary.width : -r.summary.width / 2);

function TracedRow({ p, k }: { p: PlacedRow; k: number }) {
  const { t } = useT();
  const r = p.v.result!;
  const curves = useMemo(() => r.built.parts.map(part => ({
    d: [...part.outers, ...part.holes].map(ringD).join(''), small: Math.min(part.bbox.x1 - part.bbox.x0, part.bbox.y1 - part.bbox.y0) < SMALL_PIECE_MM, b: part.bbox
  })), [r]);
  return (
    <g transform={`translate(${leftOf(r, p.v.preset?.align ?? 'center')} ${p.top})`}>
      {curves.map((c, i) => (
        <g key={i} className={'curve' + (c.small ? ' small' : '')}>
          <path d={c.d} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
          {c.small && <rect x={c.b.x0 - 2 * k} y={c.b.y0 - 2 * k} width={c.b.x1 - c.b.x0 + 4 * k} height={c.b.y1 - c.b.y0 + 4 * k} vectorEffect="non-scaling-stroke"><title>{t('text.stage.small')}</title></rect>}
        </g>
      ))}
    </g>
  );
}

/** A converted row's real width and height. */
function SizeMarks({ p, k }: { p: PlacedRow; k: number }) {
  const r = p.v.result!, { width: w, height: h } = r.summary;
  return (
    <g className="dims" transform={`translate(${leftOf(r, p.v.preset?.align ?? 'center')} ${p.top})`}>
      <path d={`M0 ${-12 * k}H${w}M0 ${-16 * k}v${8 * k}M${w} ${-16 * k}v${8 * k}`} vectorEffect="non-scaling-stroke" />
      <text x={w / 2} y={-18 * k} fontSize={13 * k} textAnchor="middle">{w.toFixed(1)} mm</text>
      <path d={`M${w + 12 * k} 0V${h}M${w + 8 * k} 0h${8 * k}M${w + 8 * k} ${h}h${8 * k}`} vectorEffect="non-scaling-stroke" />
      <text x={w + 18 * k} y={h / 2} fontSize={13 * k} dominantBaseline="middle">{h.toFixed(1)} mm</text>
    </g>
  );
}

function LiveRow({ p, i }: { p: PlacedRow; i: number }) {
  const { font, preset } = p.v;
  const anchor = preset?.align === 'left' ? 'start' : preset?.align === 'right' ? 'end' : 'middle';
  return (
    <g className="live-text" style={{ fontFamily: `"${font?.family}"`, fontWeight: font?.weight }} fontSize={p.fontSize ?? undefined} textAnchor={anchor} data-testid={`text-live-${i}`}>
      {p.lines.map((l, n) => <text key={n} x={0} y={p.baseline + n * p.lineStep} lang="km">{l || ' '}</text>)}
    </g>
  );
}

/** All the rows in the centre of the screen, each in its own style: live while typing, then the exact outlines. */
export function TextStage() {
  const { t } = useT();
  const s = useStore(batchStore, x => x);
  const fonts = useStore(textStore, x => x.fonts);
  const views = typedViews(s, fonts);
  const placed = stackRows(views, s.ratios);
  const allTraced = views.length > 0 && views.every(v => v.result);
  const maxRef = Math.max(0, ...views.map(v => v.preset?.refHeight ?? 0));

  const content = useRef<SVGGElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const layout = JSON.stringify(placed.map(p => [p.v.row.text, p.top, p.fontSize, p.v.preset?.align, p.v.font?.id, !!p.v.result]));
  useLayoutEffect(() => {
    const measure = () => {
      const b = content.current?.getBBox();
      setBox(b && b.width > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null);
    };
    measure();
    // Webfonts may still be arriving; measure again once they are in.
    void document.fonts.ready.then(measure);
  }, [layout]);

  const pad = box ? Math.max(box.w, box.h) * 0.08 + maxRef * 0.6 : 0;
  const k = box ? Math.max(box.w, box.h) / 600 : 1;
  // Each converted row's height is written beside it, so they need room on the right.
  const marks = views.some(v => v.result) ? 80 * k : 0;
  const viewBox = box ? `${box.x - pad - maxRef * 0.5} ${box.y - pad} ${box.w + pad * 2 + maxRef * 0.5 + marks} ${box.h + pad * 2}` : '0 0 100 100';
  const only = views.length === 1 ? views[0].result?.summary : null;
  const size = only ? { w: only.width, h: only.height } : box;
  const barX = box ? box.x - maxRef * 0.35 : 0;
  const mode = allTraced ? t('text.stage.curves') : t('text.stage.preview');

  return (
    <section className="canvas-area text-stage" aria-label={mode} data-testid="text-stage">
      <div className="canvas-bar">
        <div className="group">
          <span className={'stage-mode' + (allTraced ? ' ok' : '')}><Icon name={allTraced ? 'path' : 'text'} size={16} />{mode}</span>
        </div>
        {size && (
          <div className="group stage-dims" data-testid="stage-dims">
            <Icon name="ruler" size={16} />
            {/* The stack is only how rows are shown here, so its overall size means something for one row alone. */}
            {views.length > 1 ? <b>{t('text.rowsTyped', { n: views.length })}</b> : (
              <>
                {!allTraced && <span className="hint">{t('text.stage.approx')}:</span>}
                <b>{size.w.toFixed(0)} × {size.h.toFixed(0)} mm</b>
              </>
            )}
          </div>
        )}
      </div>
      <div className="canvas-wrap stage-wrap">
        {!views.length ? (
          <div className="empty"><span className="empty-icon"><Icon name="text" size={28} /></span><p>{t('text.stage.empty')}</p></div>
        ) : (
          <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label={views.map(v => v.row.text).join(' · ')} className="stage-svg">
            <g ref={content} data-testid={views.some(v => v.result) ? 'text-curves' : undefined}>
              {placed.map((p, i) => (
                p.v.result ? <TracedRow key={p.v.row.id} p={p} k={k} />
                  : p.fontSize ? <LiveRow key={p.v.row.id} p={p} i={i} />
                    // A row without its font is never drawn in another one; this says why it is not there.
                    : (p.v.problem === 'font' || p.v.problem === 'preset') && (
                      <text key={p.v.row.id} className="stage-missing" x={0} y={p.top + p.height * 0.7} fontSize={p.height * 0.35} textAnchor="middle">
                        ⚠ {p.v.preset ? `${p.v.preset.name}: ${t('text.preset.fontMissingShort')}` : t('text.row.pickStyle')}
                      </text>
                    )
              ))}
            </g>
            {box && placed.map(p => p.v.result && <SizeMarks key={p.v.row.id} p={p} k={k} />)}
            {box && placed.map(p => p.fontSize && p.v.preset && (
              <g key={p.v.row.id} className="ref-bar" data-testid="ref-bar">
                <path d={`M${barX} ${p.baseline - p.v.preset.refHeight}V${p.baseline}M${barX - 4 * k} ${p.baseline - p.v.preset.refHeight}h${8 * k}M${barX - 4 * k} ${p.baseline}h${8 * k}`} vectorEffect="non-scaling-stroke" />
                <text x={barX} y={p.baseline - p.v.preset.refHeight - 8 * k} fontSize={13 * k} textAnchor="middle">{t('text.stage.ref', { glyph: glyphOf(p.v.preset), h: p.v.preset.refHeight })}</text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </section>
  );
}
