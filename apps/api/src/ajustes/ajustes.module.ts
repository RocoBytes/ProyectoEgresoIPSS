import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { AjustesController } from './ajustes.controller';
import { AjustesService } from './ajustes.service';

@Module({ imports: [AccesoModule], controllers: [AjustesController], providers: [AjustesService] })
export class AjustesModule {}
