import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { AdminOnly } from '../auth/admin-only.decorator';
import { AssetDto, SearchDto, TxDto } from './investments.dto';
import { InvestmentsService } from './investments.service';
import { InflationService } from './inflation.service';

class UpdateAssetDto extends PartialType(AssetDto) {}
class UpdateTxDto extends PartialType(TxDto) {}

@AdminOnly()
@Controller('investments')
export class InvestmentsController {
  constructor(
    private readonly investments: InvestmentsService,
    private readonly inflation: InflationService,
  ) {}

  @Get() list() {
    return this.investments.list();
  }
  @Get('search') search(@Query() q: SearchDto) {
    return this.investments.search(q.q);
  }
  @Get('inflation') getInflation() {
    return this.inflation.get();
  }
  @Post('refresh') refresh() {
    return this.investments.refreshAll();
  }

  @Post('assets') createAsset(@Body() dto: AssetDto) {
    return this.investments.createAsset(dto);
  }
  @Patch('assets/:id') updateAsset(
    @Param('id') id: string,
    @Body() dto: UpdateAssetDto,
  ) {
    return this.investments.updateAsset(id, dto);
  }
  @Delete('assets/:id') deleteAsset(@Param('id') id: string) {
    return this.investments.deleteAsset(id);
  }

  @Post('assets/:id/txs') createTx(
    @Param('id') id: string,
    @Body() dto: TxDto,
  ) {
    return this.investments.createTx(id, dto);
  }
  @Patch('txs/:id') updateTx(
    @Param('id') id: string,
    @Body() dto: UpdateTxDto,
  ) {
    return this.investments.updateTx(id, dto);
  }
  @Delete('txs/:id') deleteTx(@Param('id') id: string) {
    return this.investments.deleteTx(id);
  }
}
