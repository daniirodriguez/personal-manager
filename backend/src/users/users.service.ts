import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import * as bcrypt from 'bcrypt'
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class UsersService {
  // Inyectamos Prisma para poder hablar con Supabase
  constructor(private readonly prisma: PrismaService) {}

  async create(createUserDto: CreateUserDto) {
    // 1. Triturar la contraseña (el número 10 es el nivel de seguridad del hash)
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);

    // 2. Guardar en la base de datos
    const newUser = await this.prisma.user.create({
      data: {
        email: createUserDto.email,
        password: hashedPassword,
        // Si no mandan rol, Prisma pondrá "GUEST" por defecto
        role: createUserDto.role, 
      },
    });

    // 3. Limpiar la respuesta (separamos el password del resto de datos)
    const { password, ...result } = newUser;
    
    // Devolvemos el usuario sin la contraseña
    return result; 
  }

  findAll() {
    return `This action returns all users`;
  }

  findOne(id: number) {
    return `This action returns a #${id} user`;
  }

  update(id: number, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }
}
