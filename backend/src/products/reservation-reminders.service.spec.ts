import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { madridCalendarDate, ReservationRemindersService } from './reservation-reminders.service';
import * as nodemailer from 'nodemailer';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

describe('Reservation reminders', () => {
  const product = {
    id: 'reservation-1', name: 'Reserved product', sku: 'SKU-1', supplier: 'Shop',
    reservationReleaseDate: new Date('2026-12-30T00:00:00Z'),
  };
  let sendMail: jest.Mock;
  let prisma: { product: { findMany: jest.Mock; updateMany: jest.Mock } };
  let config: { get: jest.Mock };
  let service: ReservationRemindersService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-10T08:00:00Z'));
    sendMail = jest.fn().mockResolvedValue({});
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    prisma = { product: {
      findMany: jest.fn().mockResolvedValue([product]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    } };
    config = { get: jest.fn(key => ({ MAIL_TO: 'owner@example.test', MAIL_FROM: 'erp@example.test' })[key]) };
    service = new ReservationRemindersService(prisma as unknown as PrismaService, config as unknown as ConfigService);
  });
  afterEach(() => jest.useRealTimers());

  it('selects only unsent reservations releasing between today and 20 days from today', async () => {
    await service.checkReservationReleases();
    expect(prisma.product.findMany).toHaveBeenCalledWith({ where: {
      status: 'RESERVA', reservationReminder20SentAt: null,
      reservationReleaseDate: {
        gte: new Date('2026-12-10T00:00:00Z'), lte: new Date('2026-12-30T00:00:00Z'),
      },
    } });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      subject: 'Reserva próxima: Reserved product — 20 días',
      to: 'owner@example.test',
      text: expect.stringContaining('Fecha de lanzamiento: 30/12/2026'),
    }));
  });

  it('catches up when fewer than 20 days remain', async () => {
    jest.setSystemTime(new Date('2026-12-20T08:00:00Z'));
    await service.checkReservationReleases();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ subject: expect.stringContaining('10 días') }));
  });

  it('does not resend when another execution already claimed the reminder', async () => {
    prisma.product.updateMany.mockResolvedValue({ count: 0 });
    await service.checkReservationReleases();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('claims the same release date and reservation status atomically before sending', async () => {
    await service.checkReservationReleases();
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: product.id, status: 'RESERVA', reservationReleaseDate: product.reservationReleaseDate, reservationReminder20SentAt: null },
      data: { reservationReminder20SentAt: new Date() },
    });
  });

  it('releases a failed delivery for retry and continues with other products', async () => {
    prisma.product.findMany.mockResolvedValue([product, { ...product, id: 'reservation-2' }]);
    sendMail.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await service.checkReservationReleases();
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: product.id, reservationReminder20SentAt: new Date() },
      data: { reservationReminder20SentAt: null },
    });
  });

  it('leaves reminders pending if the sender or recipient is missing', async () => {
    config.get.mockReturnValue(undefined);
    await service.checkReservationReleases();
    expect(sendMail).not.toHaveBeenCalled();
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });

  it('does nothing when no reminder is due', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.checkReservationReleases();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([
    ['2026-12-10T23:30:00Z', '2026-12-11'],
    ['2026-07-10T22:30:00Z', '2026-07-11'],
    ['2026-03-29T00:30:00Z', '2026-03-29'],
    ['2026-10-25T01:30:00Z', '2026-10-25'],
  ])('uses the Madrid calendar date for %s', (instant, expected) => {
    expect(madridCalendarDate(new Date(instant)).toISOString().slice(0, 10)).toBe(expected);
  });
});
