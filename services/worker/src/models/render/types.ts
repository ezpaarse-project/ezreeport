export interface Position {
  // oxlint-disable-next-line id-length
  x: number;
  // oxlint-disable-next-line id-length
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Area = Position & Size;

export interface Margin {
  vertical: number;
  horizontal: number;
}
