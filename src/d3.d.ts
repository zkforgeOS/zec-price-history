// Types for the few d3 functions used here.
declare module "d3-scale" {
  export interface NumericScale {
    (value: number): number;
    domain(values: [number, number]): this;
    range(values: [number, number]): this;
    ticks(count?: number): number[];
  }
  export interface UtcScale {
    (value: number): number;
    domain(values: [number, number]): this;
    range(values: [number, number]): this;
    invert(value: number): Date;
    ticks(count?: number): Date[];
  }
  export function scaleLinear(): NumericScale;
  export function scaleLog(): NumericScale;
  export function scaleUtc(): UtcScale;
}

declare module "d3-shape" {
  export interface LineShape<T> {
    (data: readonly T[]): string | null;
    x(accessor: (item: T) => number): this;
    y(accessor: (item: T) => number): this;
  }
  export interface AreaShape<T> {
    (data: readonly T[]): string | null;
    x(accessor: (item: T) => number): this;
    y0(accessor: (item: T) => number): this;
    y1(accessor: (item: T) => number): this;
  }
  export function line<T>(): LineShape<T>;
  export function area<T>(): AreaShape<T>;
}
