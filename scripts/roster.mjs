export const rankingDate = "2026-12-14";

export const note =
  "第一版是兹维列夫和莱巴金娜的正手、反手、发球。文件缺失时画面显示尚未完成。";

export const players = [
  { id: "zverev", nameZh: "兹维列夫", nameEn: "Alexander Zverev", gender: "men", rank: 1 },
  { id: "sinner", nameZh: "辛纳", nameEn: "Jannik Sinner", gender: "men", rank: 2 },
  { id: "alcaraz", nameZh: "阿尔卡拉斯", nameEn: "Carlos Alcaraz", gender: "men", rank: 3 },
  { id: "rybakina", nameZh: "莱巴金娜", nameEn: "Elena Rybakina", gender: "women", rank: 1 },
  { id: "andreeva", nameZh: "安德烈耶娃", nameEn: "Mirra Andreeva", gender: "women", rank: 2 },
  { id: "sabalenka", nameZh: "萨巴伦卡", nameEn: "Aryna Sabalenka", gender: "women", rank: 3 },
];

/** 第一版界面只放出这两位。其余球员留在 players 里，加入时把 id 放进这个列表并补上 glb。 */
export const releasedPlayerIds = ["zverev", "rybakina"];

export const strokes = [
  { id: "forehand", nameZh: "正手" },
  { id: "backhand", nameZh: "反手" },
  { id: "serve", nameZh: "发球" },
];

export function buildManifest() {
  const clips = [];
  const released = releasedPlayerIds.map((id) => {
    const player = players.find((item) => item.id === id);
    if (!player) throw new Error(`名册里没有 ${id}`);
    return player;
  });
  for (const player of released) {
    for (const stroke of strokes) {
      clips.push({
        playerId: player.id,
        nameZh: player.nameZh,
        nameEn: player.nameEn,
        gender: player.gender,
        rank: player.rank,
        stroke: stroke.id,
        strokeZh: stroke.nameZh,
        glb: `/models/${player.id}/${stroke.id}.glb`,
        placeholder: true,
        source: "placeholder",
        revision: 1,
      });
    }
  }
  return { rankingDate, note, clips };
}
