import { expect, test } from '@playwright/test';
import { CARLA, fechaSantiago, ingresar, pdf } from './ayudas';

test('Carla registra una reunión con participantes y le vincula un ajuste', async ({ page }) => {
  await ingresar(page, CARLA);

  // Un ajuste abierto propio para vincular: la prueba no depende de lo que dejaron las anteriores.
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Nuevo ajuste' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo ajuste' })).toBeVisible();
  await page.getByLabel('Carrera', { exact: true }).selectOption({ label: 'Ingeniería en Informática' });
  await page.getByLabel('Nombre de la asignatura').selectOption({ label: 'Big Data' });
  await page.getByLabel('Procedencia de la información').selectOption({ label: 'Comité Curricular' });
  await page.getByLabel('Tipo de modificación').selectOption({ label: 'Actualización de contenidos' });
  await page.getByLabel('¿La modificación se incorpora?').selectOption({ label: 'Sí' });
  await page
    .getByLabel('Retroalimentación')
    .fill('El comité pidió reforzar el procesamiento distribuido y la calidad de datos en el curso.');
  await page.getByLabel('Fecha de solicitud de la modificación').fill(fechaSantiago());
  await page.getByRole('button', { name: 'Guardar ajuste' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Ajuste registrado' })).toBeVisible();
  const folio = (await page.getByText(/^R-\d{4}-\d+$/).textContent()) ?? '';

  // La reunión: sector, tipo de instancia, fecha, nombre y dos participantes con foto propia.
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Reuniones' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reuniones' })).toBeVisible();
  await page.getByRole('link', { name: 'Nueva reunión' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nueva reunión' })).toBeVisible();

  await page.getByLabel('Sector', { exact: true }).selectOption({ label: 'Tecnologías' });
  await page.getByLabel('Tipo de instancia', { exact: true }).selectOption({ label: 'Comité sectorial' });
  await page.getByLabel('Fecha de la reunión').fill(fechaSantiago());
  await page.getByLabel('Nombre de la reunión').fill('Comité sectorial de tecnologías e2e');

  await page.getByLabel('Nombre del participante 1').fill('Marta Ruiz');
  await page.getByLabel('Profesión del participante 1 (opcional)').fill('Ingeniera civil industrial');
  await page.getByLabel('Tipo de vínculo del participante 1').selectOption({ label: 'Empleador' });
  await page.getByLabel('Cargo del participante 1').fill('Gerente de operaciones');
  await page.getByLabel('Organización del participante 1').fill('Empresa Andes');

  await page.getByRole('button', { name: 'Agregar participante' }).click();
  await page.getByLabel('Nombre del participante 2').fill('Luis Paz');
  await page.getByLabel('Tipo de vínculo del participante 2').selectOption({ label: 'Académico' });

  await page.getByLabel('Acta de la reunión').setInputFiles(pdf('acta-comite-e2e.pdf'));
  await page.getByRole('button', { name: 'Guardar reunión' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Reunión registrada' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver la reunión' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Comité sectorial de tecnologías e2e' })).toBeVisible();
  await expect(page.getByText('Marta Ruiz')).toBeVisible();
  await expect(page.getByText('Luis Paz')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Descargar acta-comite-e2e.pdf' })).toBeVisible();

  // El diálogo busca en los ajustes abiertos del sector: por el folio aparece solo el recién creado.
  await page.getByRole('button', { name: 'Vincular ajustes' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Vincular ajustes' });
  await dialogo.getByLabel('Buscar ajustes del sector').fill(folio);
  await dialogo.getByRole('button', { name: 'Buscar' }).click();
  const fila = dialogo.getByRole('row').filter({ hasText: folio });
  await expect(fila).toBeVisible();
  await fila.getByRole('checkbox').check();
  await dialogo.getByRole('button', { name: 'Guardar vínculos' }).click();

  await expect(page.getByText('Los ajustes vinculados quedaron guardados.')).toBeVisible();
  const enlace = page.getByRole('link', { name: new RegExp(folio) });
  await expect(enlace).toBeVisible();

  // El detalle del ajuste muestra a la reunión y sus participantes estructurados.
  await enlace.click();
  await expect(page.getByRole('heading', { name: 'Reunión de origen' })).toBeVisible();
  await expect(page.getByText('Comité sectorial de tecnologías e2e')).toBeVisible();
  await expect(page.getByText('Marta Ruiz')).toBeVisible();
  await expect(page.getByText(/Empleador/)).toBeVisible();
  await expect(page.getByText('Ingeniera civil industrial · Gerente de operaciones · Empresa Andes')).toBeVisible();
  await expect(page.getByText('Luis Paz')).toBeVisible();
});
