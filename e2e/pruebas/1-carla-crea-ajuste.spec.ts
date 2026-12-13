import { expect, test } from '@playwright/test';
import { CARLA, fechaSantiago, ingresar } from './ayudas';

test('Carla registra un ajuste y lo encuentra en Registros', async ({ page }) => {
  await ingresar(page, CARLA);
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Nuevo ajuste' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo ajuste' })).toBeVisible();

  await page.getByLabel('Carrera', { exact: true }).selectOption({ label: 'Ingeniería en Informática' });
  await page.getByLabel('Nombre de la asignatura').selectOption({ label: 'Hacking Ético' });
  await page.getByLabel('Procedencia de la información').selectOption({ label: 'Comité Curricular' });
  await page.getByLabel('Tipo de modificación').selectOption({ label: 'Actualización de contenidos' });
  await page.getByLabel('¿La modificación se incorpora?').selectOption({ label: 'Sí' });
  await page
    .getByLabel('Retroalimentación')
    .fill('El comité pidió incorporar pruebas de penetración y análisis de riesgos en los contenidos.');
  await page
    .getByRole('textbox', { name: /^Resumen del ajuste/ })
    .fill('Se suman contenidos de ciberseguridad ofensiva a la asignatura.');
  // Sin fecha de aplicación: el ajuste puede registrarse antes de aplicarse y nace abierto igual.
  await page.getByLabel('Fecha de solicitud de la modificación').fill(fechaSantiago());

  await page.getByRole('button', { name: 'Guardar ajuste' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Ajuste registrado' })).toBeVisible();
  await expect(page.getByText('El ajuste quedó guardado y abierto')).toBeVisible();
  const folio = page.getByText(/^R-\d{4}-\d+$/);
  await expect(folio).toBeVisible();
  const correlativo = (await folio.textContent()) ?? '';

  // El listado ordena por fecha de solicitud descendente: el ajuste de hoy queda en la primera página.
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Registros' }).click();
  const fila = page.getByRole('row').filter({ hasText: correlativo });
  await expect(fila).toBeVisible();
  await expect(fila).toContainText('Ingeniería en Informática');
  await expect(fila).toContainText('Comité Curricular');
  await expect(fila).toContainText('Actualización de contenidos');
  await expect(fila).toContainText('Abierto');
});
