import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { VaultService } from './vault.service';
import {
  AccountDto,
  SectionDto,
  CardDto,
  HolderDto,
  ImportDto,
  LineDto,
  SecretQueryDto,
  SECRET_FIELDS,
} from './dto/accounts.dto';

type Partial<T> = { [K in keyof T]?: T[K] };

const trimOrNull = (v: string | null | undefined) =>
  v == null ? v : v.trim() || null;
const digits = (v: string | null | undefined) =>
  v == null ? v : v.replace(/\D/g, '') || null;

/**
 * Cuentas: titulares, líneas, medios de pago y cuentas de plataformas.
 * La lista nunca incluye secretos; cada uno se pide aparte (getSecret).
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: VaultService,
  ) {}

  // ---------- lectura ----------

  async overview() {
    const [sections, holders, lines, cards, accounts] = await Promise.all([
      this.prisma.accountSection.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.accountHolder.findMany({ orderBy: { createdAt: 'asc' } }),
      this.prisma.phoneLine.findMany({ orderBy: { createdAt: 'asc' } }),
      this.prisma.paymentCard.findMany({ orderBy: { createdAt: 'asc' } }),
      this.prisma.account.findMany({
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      sections,
      holders,
      lines: lines.map(({ pinEnc, pukEnc, ...l }) => ({
        ...l,
        hasPin: !!pinEnc,
        hasPuk: !!pukEnc,
      })),
      cards: cards.map(({ numberEnc, cvvEnc, ...c }) => ({
        ...c,
        hasNumber: !!numberEnc,
        hasCvv: !!cvvEnc,
      })),
      accounts: accounts.map(({ passwordEnc, ...a }) => ({
        ...a,
        hasPassword: !!passwordEnc,
      })),
    };
  }

  async getSecret({ kind, id, field }: SecretQueryDto) {
    if (!(SECRET_FIELDS[kind] as readonly string[]).includes(field)) {
      throw new BadRequestException(
        'Ese dato no es un secreto de este elemento.',
      );
    }
    const column = `${field}Enc`;
    const row: Record<string, unknown> | null =
      kind === 'account'
        ? await this.prisma.account.findUnique({ where: { id } })
        : kind === 'card'
          ? await this.prisma.paymentCard.findUnique({ where: { id } })
          : await this.prisma.phoneLine.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('No existe.');
    return { value: this.vault.decrypt(row[column] as string | null) };
  }

  // ---------- titulares ----------

  createHolder(dto: HolderDto) {
    return this.prisma.accountHolder.create({
      data: { name: dto.name.trim(), relation: trimOrNull(dto.relation) },
    });
  }
  updateHolder(id: string, dto: Partial<HolderDto>) {
    return this.prisma.accountHolder.update({
      where: { id },
      data: this.holderData(dto),
    });
  }
  deleteHolder(id: string) {
    return this.prisma.accountHolder.delete({ where: { id } });
  }
  private holderData(dto: Partial<HolderDto>) {
    return {
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.relation !== undefined && { relation: trimOrNull(dto.relation) }),
    };
  }

  // ---------- líneas ----------

  async createLine(dto: LineDto) {
    const { pinEnc, pukEnc, ...data } = this.lineData(dto);
    const line = await this.prisma.phoneLine.create({
      data: { ...data, device: dto.device.trim(), pinEnc, pukEnc },
    });
    return this.stripLine(line);
  }
  async updateLine(id: string, dto: Partial<LineDto>) {
    return this.stripLine(
      await this.prisma.phoneLine.update({
        where: { id },
        data: this.lineData(dto),
      }),
    );
  }
  deleteLine(id: string) {
    return this.prisma.phoneLine
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }
  private lineData(dto: Partial<LineDto>) {
    return {
      ...(dto.device !== undefined && { device: dto.device.trim() }),
      ...(dto.phone !== undefined && { phone: trimOrNull(dto.phone) }),
      ...(dto.operator !== undefined && { operator: trimOrNull(dto.operator) }),
      ...(dto.notes !== undefined && { notes: trimOrNull(dto.notes) }),
      ...(dto.holderId !== undefined && { holderId: dto.holderId || null }),
      ...(dto.pin !== undefined && {
        pinEnc: this.vault.encrypt(trimOrNull(dto.pin)),
      }),
      ...(dto.puk !== undefined && {
        pukEnc: this.vault.encrypt(trimOrNull(dto.puk)),
      }),
    };
  }
  private stripLine<
    T extends { pinEnc: string | null; pukEnc: string | null },
  >({ pinEnc, pukEnc, ...l }: T) {
    return { ...l, hasPin: !!pinEnc, hasPuk: !!pukEnc };
  }

  // ---------- medios de pago ----------

  async createCard(dto: CardDto) {
    const data = this.cardData(dto);
    return this.stripCard(
      await this.prisma.paymentCard.create({
        data: { ...data, bank: dto.bank.trim() },
      }),
    );
  }
  async updateCard(id: string, dto: Partial<CardDto>) {
    return this.stripCard(
      await this.prisma.paymentCard.update({
        where: { id },
        data: this.cardData(dto),
      }),
    );
  }
  deleteCard(id: string) {
    return this.prisma.paymentCard
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }
  private cardData(dto: Partial<CardDto>) {
    const number = dto.number !== undefined ? digits(dto.number) : undefined;
    return {
      ...(dto.bank !== undefined && { bank: dto.bank.trim() }),
      ...(dto.expiry !== undefined && { expiry: trimOrNull(dto.expiry) }),
      ...(dto.notes !== undefined && { notes: trimOrNull(dto.notes) }),
      ...(dto.holderId !== undefined && { holderId: dto.holderId || null }),
      ...(dto.cvv !== undefined && {
        cvvEnc: this.vault.encrypt(trimOrNull(dto.cvv)),
      }),
      ...(number !== undefined && {
        numberEnc: this.vault.encrypt(number),
        last4: number ? number.slice(-4) : null,
      }),
      ...(number === undefined &&
        dto.last4 !== undefined && { last4: dto.last4 || null }),
    };
  }
  private stripCard<
    T extends { numberEnc: string | null; cvvEnc: string | null },
  >({ numberEnc, cvvEnc, ...c }: T) {
    return { ...c, hasNumber: !!numberEnc, hasCvv: !!cvvEnc };
  }

  // ---------- secciones ----------

  async createSection(dto: SectionDto) {
    return this.uniqueName(() =>
      this.prisma.accountSection.create({
        data: { name: dto.name.trim(), type: dto.type },
      }),
    );
  }
  async updateSection(id: string, dto: Partial<SectionDto>) {
    return this.uniqueName(() =>
      this.prisma.accountSection.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.type !== undefined && { type: dto.type }),
        },
      }),
    );
  }
  /** Nombre repetido → 409 con un mensaje claro en lugar de un error 500. */
  private async uniqueName<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException('Ya existe una sección con ese nombre.');
      }
      throw err;
    }
  }
  /** Borra la sección y, con ella, sus cuentas. */
  async deleteSection(id: string) {
    const accounts = await this.prisma.account.count({
      where: { sectionId: id },
    });
    await this.prisma.accountSection.delete({ where: { id } });
    return { deleted: true, accounts };
  }

  // ---------- cuentas ----------

  async createAccount(dto: AccountDto) {
    const data = this.accountData(dto);
    const created = await this.prisma.account.create({
      data: { ...data, sectionId: dto.sectionId, email: dto.email.trim() },
    });
    return this.stripAccount(created);
  }
  async updateAccount(id: string, dto: Partial<AccountDto>) {
    return this.stripAccount(
      await this.prisma.account.update({
        where: { id },
        data: this.accountData(dto),
      }),
    );
  }
  deleteAccount(id: string) {
    return this.prisma.account
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }
  private accountData(dto: Partial<AccountDto>) {
    return {
      ...(dto.sectionId !== undefined && { sectionId: dto.sectionId }),
      ...(dto.email !== undefined && { email: dto.email.trim() }),
      ...(dto.alias !== undefined && { alias: trimOrNull(dto.alias) }),
      ...(dto.status !== undefined && { status: dto.status }),
      ...(dto.goodQueue !== undefined && { goodQueue: dto.goodQueue }),
      ...(dto.address !== undefined && { address: trimOrNull(dto.address) }),
      ...(dto.notes !== undefined && { notes: trimOrNull(dto.notes) }),
      ...(dto.lastUsedAt !== undefined && {
        lastUsedAt: dto.lastUsedAt
          ? new Date(dto.lastUsedAt.slice(0, 10))
          : null,
      }),
      ...(dto.holderId !== undefined && { holderId: dto.holderId || null }),
      ...(dto.lineId !== undefined && { lineId: dto.lineId || null }),
      ...(dto.cardId !== undefined && { cardId: dto.cardId || null }),
      ...(dto.password !== undefined && {
        passwordEnc: this.vault.encrypt(dto.password ?? null),
      }),
    };
  }
  private stripAccount<T extends { passwordEnc: string | null }>({
    passwordEnc,
    ...a
  }: T) {
    return { ...a, hasPassword: !!passwordEnc };
  }

  // ---------- importación (todo o nada) ----------

  async import(dto: ImportDto) {
    // Se comprueba la clave antes de empezar, para no dejar nada a medias.
    this.vault.encrypt('comprobación');
    return this.prisma.$transaction(
      async (tx) => {
        const holderIds = new Map<string, string>();
        for (const h of dto.holders) {
          const row = await tx.accountHolder.create({
            data: { name: h.name.trim(), relation: trimOrNull(h.relation) },
          });
          holderIds.set(h.ref, row.id);
        }
        const ref = (map: Map<string, string>, key?: string) =>
          key ? (map.get(key) ?? null) : null;

        const lineIds = new Map<string, string>();
        for (const l of dto.lines) {
          const { holderId, ...data } = this.lineData(l);
          void holderId;
          const row = await tx.phoneLine.create({
            data: {
              ...data,
              device: l.device.trim(),
              holderId: ref(holderIds, l.holderRef),
            },
          });
          lineIds.set(l.ref, row.id);
        }

        const cardIds = new Map<string, string>();
        for (const c of dto.cards) {
          const { holderId, ...data } = this.cardData(c);
          void holderId;
          const row = await tx.paymentCard.create({
            data: {
              ...data,
              bank: c.bank.trim(),
              holderId: ref(holderIds, c.holderRef),
            },
          });
          cardIds.set(c.ref, row.id);
        }

        // Secciones: se reutiliza la que tenga el mismo nombre (sin distinguir
        // mayúsculas); si no hay, se crea con el tipo de la primera cuenta.
        const existing = await tx.accountSection.findMany();
        const sectionIds = new Map(
          existing.map((s) => [s.name.trim().toLowerCase(), s.id]),
        );
        let createdSections = 0;
        for (const a of dto.accounts) {
          const key = a.platform.trim().toLowerCase();
          if (!sectionIds.has(key)) {
            const row = await tx.accountSection.create({
              data: { name: a.platform.trim(), type: a.type },
            });
            sectionIds.set(key, row.id);
            createdSections++;
          }
        }

        for (const a of dto.accounts) {
          const { holderId, lineId, cardId, ...data } = this.accountData({
            ...a,
            sectionId: undefined,
          });
          void holderId;
          void lineId;
          void cardId;
          await tx.account.create({
            data: {
              ...data,
              sectionId: sectionIds.get(a.platform.trim().toLowerCase()),
              email: a.email.trim(),
              holderId: ref(holderIds, a.holderRef),
              lineId: ref(lineIds, a.lineRef),
              cardId: ref(cardIds, a.cardRef),
            },
          });
        }
        return {
          sections: createdSections,
          holders: dto.holders.length,
          lines: dto.lines.length,
          cards: dto.cards.length,
          accounts: dto.accounts.length,
        };
      },
      { timeout: 60_000 },
    );
  }
}
