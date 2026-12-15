import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { montar } from '../pruebas/ayudas';
import { DialogoClaveTemporal } from './DialogoClaveTemporal';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mostrar() {
  const alCerrar = vi.fn();
  montar([{ path: '/', element: <DialogoClaveTemporal correo="nueva@instituto.example" clave="ClaveTemporalDePrueba123" alCerrar={alCerrar} /> }], '/');
  return { alCerrar, dialogo: screen.getByRole('dialog', { name: 'Clave temporal' }) };
}

// La clave existe en claro una sola vez: cerrarla por error obliga a restablecerla de nuevo.
describe('DialogoClaveTemporal', () => {
  it('Escape no la cierra; solo «Listo» o el botón de cerrar', () => {
    const { alCerrar, dialogo } = mostrar();
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(alCerrar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('si el navegador no deja copiar, pide copiarla a mano', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('sin permiso')) } });
    mostrar();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    expect((await screen.findByRole('status')).textContent).toBe('No se pudo copiar. Selecciona la clave y cópiala a mano.');
  });
});
