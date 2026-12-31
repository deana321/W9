import { validatePageContent } from "../../shared/types";

// 模板後設資料：紙張中文名＋版面統計（文字/照片/裝飾各幾個）
export const T_ART: Record<string, string> = {
  daily: "diary",
  weekly: "calendar",
  monthly: "sparkle",
  photo: "camera",
  travel: "gallery",
  special: "welcome",
};

export const PAPER_NAME: Record<string, string> = {
  blank: "空白紙",
  lined: "橫線紙",
  grid: "方格紙",
  dot: "點點紙",
  floral: "花紋紙",
  "diary-pink": "日記橫線紙",
  "planner-lav": "企劃方格紙",
  "memory-floral": "回憶花紋紙",
  "photo-cream": "相片奶油紙",
  "travel-kraft": "旅行牛皮紙",
  "party-star": "派對星星紙",
  "checker-bw": "黑白棋盤格",
  "heart-pink": "愛心滿版",
  "butterfly-lav": "蝴蝶壁紙",
  "kira-spark": "亮粉星星",
  "retro-win": "復古視窗",
  "wave-zebra": "電波斑馬紋",
};

// 建手帳／換紙可選的 6 款專屬紙
export const PAPER_OPTS = [
  "diary-pink",
  "planner-lav",
  "memory-floral",
  "photo-cream",
  "travel-kraft",
  "party-star",
];

// 花色圖案紙（用途版面選模板，花色另外挑）
export const PATTERN_OPTS = [
  "checker-bw",
  "heart-pink",
  "butterfly-lav",
  "kira-spark",
  "retro-win",
  "wave-zebra",
];

export interface TemplateMeta {
  id: string;
  name: string;
  description: string;
  cover_preview: string;
  default_content: string;
}

export interface LayoutSummary {
  paper: string;
  texts: number;
  photos: number;
  decos: number;
}

export function describeTemplate(contentJson: string): LayoutSummary {
  try {
    const raw: unknown = JSON.parse(contentJson);
    if (!validatePageContent(raw)) throw new Error("bad");
    let texts = 0;
    let photos = 0;
    let decos = 0;
    for (const n of raw.nodes) {
      if (n.type === "text") texts += 1;
      else if (n.type === "photo") photos += 1;
      else decos += 1;
    }
    return { paper: PAPER_NAME[raw.background] ?? raw.background, texts, photos, decos };
  } catch {
    return { paper: "—", texts: 0, photos: 0, decos: 0 };
  }
}

export function layoutLine(s: LayoutSummary): string {
  return `${s.paper}・文字×${s.texts}・照片×${s.photos}・裝飾×${s.decos}`;
}
