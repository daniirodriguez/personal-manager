jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { adjustYear } from './wealth.service';

describe('adjustYear (patrimonio de años de la hoja PN)', () => {
  it('sin inversiones en PN: suma su valor a 31/12', () => {
    expect(adjustYear(5000, 'NADA', 40, 30)).toBe(5040);
  });
  it('con lo invertido en PN: cambia el coste por el valor', () => {
    expect(adjustYear(8000, 'COSTE', 1200, 1000)).toBe(8200);
  });
  it('si PN ya tenía el valor, no se toca', () => {
    expect(adjustYear(8000, 'VALOR', 1200, 1000)).toBe(8000);
  });
});
