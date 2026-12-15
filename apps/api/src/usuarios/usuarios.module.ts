import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module';
import { CuentasService } from './cuentas.service';
import { UsuariosController } from './usuarios.controller';

/** Administración de cuentas desde la aplicación (ADR 0028). */
@Module({ imports: [AccesoModule], controllers: [UsuariosController], providers: [CuentasService] })
export class UsuariosModule {}
