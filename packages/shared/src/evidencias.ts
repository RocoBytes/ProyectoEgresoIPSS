/** Referencia a un archivo guardado como evidencia (acta, foto o evidencia de cierre). */
export interface EvidenciaResumen {
  id: string;
  nombreOriginal: string;
  mime: string;
  tamano: number;
  sha256: string;
}
