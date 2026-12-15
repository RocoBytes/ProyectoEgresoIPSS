import { Module } from '@nestjs/common';
import { AccesoModule } from './acceso/acceso.module';
import { AjustesModule } from './ajustes/ajustes.module';
import { CatalogosModule } from './catalogos/catalogos.module';
import { ComunModule } from './comun/comun.module';
import { ConfiguracionModule } from './configuracion.module';
import { EvidenciasModule } from './evidencias/evidencias.module';
import { MallasModule } from './mallas/mallas.module';
import { PrismaModule } from './prisma/prisma.module';
import { RegistrosModule } from './registros/registros.module';
import { ReportesModule } from './reportes/reportes.module';
import { ReunionesModule } from './reuniones/reuniones.module';
import { SaludModule } from './salud/salud.module';
import { UsuariosModule } from './usuarios/usuarios.module';

@Module({ imports: [ConfiguracionModule, ComunModule, PrismaModule, AccesoModule, CatalogosModule, EvidenciasModule, AjustesModule, RegistrosModule, ReunionesModule, MallasModule, ReportesModule, UsuariosModule, SaludModule] })
export class AppModule {}
