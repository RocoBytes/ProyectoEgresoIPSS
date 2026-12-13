import { pipeline } from 'node:stream/promises';
import { BadRequestException, Controller, Logger, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, TODOS_LOS_ROLES } from '../acceso/roles';
import { BINARIO, ParametroId, RespuestaDeError } from '../openapi/decoradores';
import { EvidenciasService } from './evidencias.service';

/** Cabecera Content-Disposition con respaldo ASCII y el nombre real en UTF-8 (RFC 6266 / 5987). */
export function dispositionDe(nombre: string): string {
  const respaldo = nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const codificado = encodeURIComponent(nombre).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${respaldo}"; filename*=UTF-8''${codificado}`;
}

@ApiTags('evidencias')
@Controller('evidencias')
export class EvidenciasController {
  private readonly registro = new Logger(EvidenciasController.name);

  constructor(private readonly evidencias: EvidenciasService) {}

  // La descarga es siempre por la API y con sesión; nunca se sirve el directorio de archivos.
  @ApiOperation({ summary: 'Descarga una evidencia', description: 'El hash SHA-256 se verifica antes de enviar el archivo.' })
  @ParametroId('Id de la evidencia.')
  @ApiOkResponse({ description: 'El archivo, como adjunto con su nombre original.', content: { 'application/pdf': { schema: BINARIO }, 'image/jpeg': { schema: BINARIO }, 'image/png': { schema: BINARIO } } })
  @RespuestaDeError(400, 'El identificador de la evidencia no es válido.')
  @RespuestaDeError(404, 'No encontramos esa evidencia.')
  @RespuestaDeError(500, 'El archivo no coincide con su hash: la evidencia está dañada.')
  @Roles(...TODOS_LOS_ROLES)
  @Get(':id/descarga')
  async descargar(
    @Param('id', new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('El identificador de la evidencia no es válido') })) id: string,
    @Res() respuesta: Response,
  ): Promise<void> {
    const { archivo, manejador } = await this.evidencias.prepararDescarga(id);
    try {
      // Las cabeceras se fijan solo después de verificar el hash.
      respuesta.setHeader('Content-Type', archivo.mime);
      respuesta.setHeader('Content-Length', String(archivo.tamano));
      respuesta.setHeader('Content-Disposition', dispositionDe(archivo.nombreOriginal));
      // El archivo lo subió un usuario: ni se interpreta distinto a lo declarado ni puede ejecutar nada.
      respuesta.setHeader('X-Content-Type-Options', 'nosniff');
      respuesta.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
      respuesta.setHeader('Cache-Control', 'private, no-store');
      await pipeline(manejador.createReadStream({ start: 0, autoClose: false }), respuesta);
    } catch {
      // Con las cabeceras ya enviadas no se puede escribir un cuerpo de error: se corta la conexión.
      // Solo el id de la evidencia al log, nunca el mensaje del error (puede traer la ruta).
      this.registro.error(`La entrega de la evidencia ${id} se interrumpió`);
      respuesta.destroy();
    } finally {
      await manejador.close().catch(() => undefined);
    }
  }
}
