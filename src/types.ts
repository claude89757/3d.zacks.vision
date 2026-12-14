export type Gender = "men" | "women";

export type Stroke = "forehand" | "backhand" | "serve";

export type ModelSource = "placeholder" | "astra" | "unspecified";

export interface ClipEntry {
  playerId: string;
  nameZh: string;
  nameEn: string;
  gender: Gender;
  rank: number;
  stroke: Stroke;
  strokeZh: string;
  glb: string;
  placeholder: boolean;
  source: ModelSource;
  revision?: number;
}

export interface Manifest {
  rankingDate: string;
  note: string;
  clips: ClipEntry[];
}
