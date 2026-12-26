import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../core/database/prisma/prisma.service";

@Injectable()
export class ProfileRepository {
  constructor(private readonly prisma: PrismaService) {}

  async replaceImage(userId: string, image: string) {
    const where = { id: userId };
    const [previous] = await this.prisma.$transaction([
      this.prisma.user.findUniqueOrThrow({ where, select: { image: true } }),
      this.prisma.user.update({ where, data: { image } }),
    ]);
    return previous.image;
  }
}
