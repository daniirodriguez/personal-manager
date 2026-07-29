import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
// Puedes dejar las importaciones de CreateProductDto y UpdateProductDto que vengan por defecto

@Injectable()
export class ProductsService {
  // Inyectamos la base de datos
  constructor(private prisma: PrismaService) {}

  // Mantenemos la función de crear (la usaremos más adelante)
  create(createProductDto: any) {
    return 'This action adds a new product';
  }

  // AQUÍ ESTÁ LA MAGIA: Buscamos todo el inventario
  findAll() {
    return this.prisma.product.findMany();
  }

  // ... deja el resto de funciones (findOne, update, remove) tal cual están
}