import type { OperationObject } from '@nestjs/swagger';
import { fusionarRespuesta } from './documento';

const ERROR = { $ref: '#/components/schemas/RespuestaError' };
const CREDENCIALES = { $ref: '#/components/schemas/RespuestaCredencialesIncorrectas' };
const PENDIENTE = { $ref: '#/components/schemas/RespuestaCambioClavePendiente' };
const json = (schema: object) => ({ 'application/json': { schema } });

describe('fusionarRespuesta', () => {
  it('conserva la descripción y el esquema propios de la ruta y les suma los deducidos', () => {
    const respuestas: OperationObject['responses'] = { '401': { description: 'La contraseña actual no coincide.', content: json(CREDENCIALES) } };
    fusionarRespuesta(respuestas, '401', ['Sin sesión, o la sesión venció o se cerró.'], [ERROR]);
    expect(respuestas['401']).toEqual({ description: 'La contraseña actual no coincide. Sin sesión, o la sesión venció o se cerró.', content: json({ oneOf: [CREDENCIALES, ERROR] }) });
  });

  it('no repite un esquema que la ruta ya declara', () => {
    const respuestas: OperationObject['responses'] = { '403': { description: 'Fuera de tu alcance.', content: json(ERROR) } };
    fusionarRespuesta(respuestas, '403', ['El rol no tiene permiso.', 'Contraseña temporal.'], [ERROR, PENDIENTE]);
    expect(respuestas['403']).toEqual({ description: 'Fuera de tu alcance. El rol no tiene permiso. Contraseña temporal.', content: json({ oneOf: [ERROR, PENDIENTE] }) });
  });

  it('sin respuesta propia ni motivos no agrega nada', () => {
    const respuestas: OperationObject['responses'] = { '200': { description: 'Bien.' } };
    fusionarRespuesta(respuestas, '403', [], []);
    expect(respuestas).toEqual({ '200': { description: 'Bien.' } });
  });
});
