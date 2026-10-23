import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto'


@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  create(createProductDto: CreateProductDto) {
    // Le decimos a Prisma que inserte los datos en la tabla
    return this.prisma.product.create({
      data: {
        ...createProductDto,
        ...(createProductDto.status === 'VENDIDO' ? { isCollected: true } : {}),
      }
    });
  }

  findAll() {
    return this.prisma.product.findMany();
  }

  findOne(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
    });
  }

  update(id: string, updateProductDto: any) {
    // Le decimos a Prisma que busque el producto por ID y actualice solo los datos que le enviamos
    return this.prisma.product.update({
      where: { id },
      data: {
        ...updateProductDto,
        ...(updateProductDto.status === 'VENDIDO' ? { isCollected: true } : {}),
      },
    });
  }

  remove(id: string) {
    return this.prisma.product.delete({
      where: { id }
    });
  }
}
