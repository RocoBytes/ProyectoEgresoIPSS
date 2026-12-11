import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { EvidenciasModule } from '../evidencias/evidencias.module';
import { ReunionesController } from './reuniones.controller';
import { ReunionesService } from './reuniones.service';

@Module({ imports: [AccesoModule, EvidenciasModule], controllers: [ReunionesController], providers: [ReunionesService] })
export class ReunionesModule {}
