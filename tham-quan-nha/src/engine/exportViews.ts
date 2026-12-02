// "Xuất phối cảnh" (owner's request): a separate PDF of perspective renders from every side, far and near: wide views
// of the house and plot, mid views of the gate, garden, porch and carport, close-ups of details, and two evening views
// with the lights on. Each page is one A3 landscape render with a caption; the renders come from Game.snapshot, so
// they always show the current model. Camera positions are in WORLD coords (plan − (7, 4.5)).
import type { Game } from './Game';

type V3 = [number, number, number];
export interface PerspectiveView { group: 'Toàn cảnh' | 'Góc trung' | 'Cận cảnh' | 'Buổi tối'; cap: string; pos: V3; target: V3; fov?: number; night?: boolean }

export const PERSPECTIVES: PerspectiveView[] = [
  // ---- far: the whole house and plot
  { group: 'Toàn cảnh', cap: 'Toàn cảnh từ trên cao, góc Đông Nam (phía đường, bên trái)', pos: [-36, 15, -18], target: [-6, 0, 1] },
  { group: 'Toàn cảnh', cap: 'Toàn cảnh từ trên cao, góc Đông Bắc (phía đường, bên phòng thờ)', pos: [-34, 14, 21], target: [-6, 0, 2] },
  { group: 'Toàn cảnh', cap: 'Nhìn chim bay: nhà, sân vườn, cổng, mái che xe', pos: [-20, 32, -16], target: [-5, 0, 1] },
  { group: 'Toàn cảnh', cap: 'Mặt tiền nhìn thẳng từ tim đường, tầm mắt', pos: [-26.5, 1.6, -0.5], target: [-6, 2.2, -0.5], fov: 45 },
  { group: 'Toàn cảnh', cap: 'Góc sau Tây Nam (lối đi bên hông, mương)', pos: [24, 10, -15], target: [2, 0, 0] },
  { group: 'Toàn cảnh', cap: 'Góc sau Tây Bắc (tường rào sau, ô mái téc nước)', pos: [24, 12, 19], target: [2, 0, 2] },
  // ---- mid: gate, garden, porch, carport
  { group: 'Góc trung', cap: 'Cổng xe 3.6 m và hàng rào sắt nhìn từ ngoài đường', pos: [-26, 1.8, 0.5], target: [-19, 1.6, 2.5], fov: 50 },
  { group: 'Góc trung', cap: 'Sân vườn Nhật nhìn từ cổng vào', pos: [-17.5, 2.6, 3.4], target: [-13, 0.4, -3.4], fov: 50 },
  { group: 'Góc trung', cap: 'Chòi mái Nhật, hồ cá koi và cầu đá', pos: [-11, 3.2, 1.5], target: [-17, 0.6, -4.5], fov: 55 },
  { group: 'Góc trung', cap: 'Hiên, bậc tam cấp và cửa chính', pos: [-13, 1.7, -2.0], target: [-6.5, 1.9, -2.0], fov: 50 },
  { group: 'Góc trung', cap: 'Mái che ô tô cạnh hiên, lối đi tấm đá', pos: [-18, 2.8, -1.8], target: [-9.5, 1.0, 3.4], fov: 50 },
  { group: 'Góc trung', cap: 'Từ hiên nhìn ra vườn và cổng', pos: [-7.4, 1.7, -2.2], target: [-15, 0.5, -3.2], fov: 60 },
  // ---- close-ups
  { group: 'Cận cảnh', cap: 'Cầu đá vòm qua hồ cá koi', pos: [-11.2, 1.0, -2.6], target: [-13.8, 0.1, -4.1], fov: 55 },
  { group: 'Cận cảnh', cap: 'Đèn đá và bờ hồ phía chòi', pos: [-13.4, 1.3, -1.0], target: [-15.5, 0.4, -2.9], fov: 55 },
  { group: 'Cận cảnh', cap: 'Cột hiên, đèn tường và bậc đá', pos: [-11.6, 1.6, -2.2], target: [-8.3, 1.8, -4.0], fov: 50 },
  { group: 'Cận cảnh', cap: 'Hàng rào: tường thấp + lan can sắt hoa văn', pos: [-21.2, 1.5, -1.6], target: [-19, 1.2, -4.2], fov: 55 },
  // ---- evening, lights on
  { group: 'Buổi tối', cap: 'Buổi tối: toàn cảnh khi bật đèn', pos: [-36, 15, -18], target: [-6, 0, 1], night: true },
  { group: 'Buổi tối', cap: 'Buổi tối: vườn, đèn đá và hiên', pos: [-17.5, 2.6, 3.4], target: [-11, 0.6, -3.0], fov: 55, night: true },
];

const PW = 3508, PH = 2480, M = 90, FONT = "'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif";

/** One A3 page per view (render + caption bar), then a PDF; downloads it. */
export async function exportPerspectivePdf(game: Game, onProgress: (s: string) => void) {
  const { pdfFromCanvases } = await import('./exportPdf');
  const pages: HTMLCanvasElement[] = [], wasNight = game.isLightsOn();
  const views = [...PERSPECTIVES.filter(v => !v.night), ...PERSPECTIVES.filter(v => v.night)];
  const date = new Date().toLocaleDateString('vi-VN');
  try {
    game.setLightsOn(false);
    for (let i = 0; i < views.length; i++) {
      const v = views[i]; onProgress(`Đang chụp phối cảnh ${i + 1}/${views.length}…`);
      if (v.night) game.setLightsOn(true);
      const iw = PW - 2 * M, ih = PH - 2 * M - 150;
      const url = game.snapshot({ pos: v.pos, target: v.target, fov: v.fov }, { w: iw, h: ih, roof: true });
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = PW; c.height = PH; const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, PW, PH); g.drawImage(img, M, M, iw, ih);
      g.strokeStyle = '#1d2430'; g.lineWidth = 3; g.strokeRect(M, M, iw, ih);
      const y = PH - M - 110;
      g.fillStyle = '#1d2430'; g.font = `700 56px ${FONT}`; g.fillText(v.cap, M, y + 40);
      g.fillStyle = '#5b6470'; g.font = `500 36px ${FONT}`; g.fillText(`PHỐI CẢNH ${String(i + 1).padStart(2, '0')} · ${v.group.toUpperCase()} · NHÀ Ở 1 TẦNG 9 × 14.06 m`, M, y + 100);
      g.textAlign = 'right'; g.fillText(`${i + 1}/${views.length} · ${date}`, PW - M, y + 100); g.textAlign = 'left';
      pages.push(c);
      await new Promise(r => setTimeout(r, 0));
    }
  } finally { game.setLightsOn(wasNight); }
  onProgress('Đang ghép file PDF…');
  const blob = await pdfFromCanvases(pages);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `phoi-canh-${new Date().toISOString().slice(0, 10)}.pdf`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
