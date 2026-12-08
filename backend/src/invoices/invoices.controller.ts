import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { AdminOnly } from '../auth/admin-only.decorator';
import {
  IssueBatchDto,
  IssueInvoiceDto,
  RegisterManualDto,
  SetPdfDto,
} from './dto/issue-invoice.dto';
import { InvoicesService } from './invoices.service';

/** Facturas de venta. Llevan datos personales: solo para el administrador. */
@AdminOnly()
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get('issuer')
  issuer() {
    return this.invoices.issuer();
  }

  @Get()
  list() {
    return this.invoices.list();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.invoices.findOne(id);
  }

  @Post()
  issue(@Body() dto: IssueInvoiceDto) {
    return this.invoices.issue(dto);
  }

  /** Registra una factura hecha a mano; después se sube su PDF. */
  @Post('manual')
  registerManual(@Body() dto: RegisterManualDto) {
    return this.invoices.registerManual(dto);
  }

  @Post('batch')
  issueBatch(@Body() dto: IssueBatchDto) {
    return this.invoices.issueBatch(dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.invoices.remove(id);
  }

  @Patch(':id/pdf')
  setPdf(@Param('id') id: string, @Body() dto: SetPdfDto) {
    return this.invoices.setPdf(id, dto.pdfPath);
  }
}
