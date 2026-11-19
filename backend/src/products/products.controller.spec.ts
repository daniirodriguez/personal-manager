import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

describe('ProductsController', () => {
  let controller: ProductsController;
  const service = {
    findAll: jest.fn().mockResolvedValue([{ id: 'p1' }]),
    remove: jest.fn().mockResolvedValue({ id: 'p1' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [{ provide: ProductsService, useValue: service }],
    }).compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delega la lectura y el borrado en el servicio', async () => {
    await expect(controller.findAll()).resolves.toEqual([{ id: 'p1' }]);
    await controller.remove('p1');
    expect(service.remove).toHaveBeenCalledWith('p1');
  });
});
