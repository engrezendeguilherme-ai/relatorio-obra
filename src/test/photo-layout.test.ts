import type { PhotoShape } from '@/lib/report-model';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitPhoto, photoDimensions, rotatePhotoShape } from '@/lib/photo-layout';
import { measurementPdf } from '@/lib/measurement-export';
import { newMeasurement, newService } from '@/lib/measurement-model';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAB//2Q==';
afterEach(() => vi.unstubAllGlobals());
describe('Formato automático das fotos', () => {
  it('gira marcações junto da foto e quatro giros recuperam a posição original', () => {
    const shape: PhotoShape = { id: 'a', kind: 'arrow' as const, color: '#dc2626', x1: .25, y1: .5, x2: .75, y2: 1 };
    expect(rotatePhotoShape(shape)).toEqual({ ...shape, x1: .5, y1: .25, x2: 0, y2: .75 });
    expect([1, 2, 3, 4].reduce(s => rotatePhotoShape(s), shape)).toEqual(shape);
  });
  it('preserva fotos horizontais, verticais e quadradas sem corte', () => {
    expect(fitPhoto(1600, 900, 180, 240)).toEqual({ width: 180, height: 101.25 });
    expect(fitPhoto(900, 1600, 180, 240)).toEqual({ width: 135, height: 240 });
    expect(fitPhoto(1000, 1000, 180, 240)).toEqual({ width: 180, height: 180 });
  });
  it('identifica as dimensões da imagem mesmo quando os dados antigos estão invertidos', async () => {
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 1600; naturalHeight = 900; decode = async () => {}; });
    expect(await photoDimensions(jpeg)).toEqual({ width: 1600, height: 900 });
  });
  it('gera página horizontal para foto horizontal e vertical para foto vertical, mantendo legendas', async () => {
    let i = 0;
    vi.stubGlobal('Image', class { src = ''; naturalWidth: number; naturalHeight: number; constructor() { const landscape = i++ === 0; this.naturalWidth = landscape ? 1600 : 900; this.naturalHeight = landscape ? 900 : 1600; } decode = async () => {}; });
    const m = { ...newMeasurement(), services: [{ ...newService(), description: 'Pintura', photos: [
      { id: 'h', data: jpeg, width: 900, height: 1600, caption: 'Horizontal' },
      { id: 'v', data: jpeg, width: 1600, height: 900, caption: 'Vertical' },
    ] }] };
    const blob = await measurementPdf(m);
    const data = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.readAsText(blob); });
    const boxes = [...data.matchAll(/\/MediaBox \[([^\]]+)\]/g)].map(match => match[1]!.split(/\s+/).map(Number));
    const horizontal = boxes.at(-2)!, vertical = boxes.at(-1)!;
    expect(horizontal[2]!).toBeGreaterThan(horizontal[3]!);
    expect(vertical[2]!).toBeLessThan(vertical[3]!);
    expect(data).toContain('Horizontal'); expect(data).toContain('Vertical');
  });
});
