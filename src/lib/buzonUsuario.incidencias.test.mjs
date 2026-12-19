import assert from 'node:assert/strict';
import {
  filtrarIncidenciasMiBuzon,
  filtrarNotificacionesFormularioIncidencia,
  incidenciaEsDeMiBuzon,
  notificacionEsDeMiBuzon,
} from './buzonUsuario.js';
import { esNotificacionFormularioIncidencia, TIPOS_NOTIF } from './contabilidadNotificaciones.js';
import { esResponsableIncidencia } from './incidenciasPos.js';

const admin = { rol: 'Administrador', nombre: 'AMR' };
const abb = { rol: 'Administrador', nombre: 'ABB' };
const fjbb = { rol: 'Administrador', nombre: 'FJBB' };
const francisco = { rol: 'Administrador', nombre: 'Francisco' };
const misael = { rol: 'Administrador', nombre: 'Misael' };
const gerente = { rol: 'Gerente', nombre: 'Ana' };
const cajero = { rol: 'Cajero', nombre: 'Juan' };
const gonzalo = { rol: 'Técnico', nombre: 'Gonzalo' };

const incForm = {
  tipo: TIPOS_NOTIF.INCIDENCIA,
  titulo: 'Falla POS',
  mensaje: '3B2 · Área: Virtual · Responsable: Gonzalo · Operación',
};
const incAntonio = {
  tipo: TIPOS_NOTIF.INCIDENCIA,
  titulo: 'Falla Virtual',
  mensaje: '3B2 · Área: Virtual · Responsable: Antonio · Operación',
};
const incFrancisco = {
  tipo: TIPOS_NOTIF.INCIDENCIA,
  titulo: 'Falla Abarrotes',
  mensaje: '3B5 · Área: Abarrotes · Responsable: Francisco · Inventario',
};
const incMisael = {
  tipo: TIPOS_NOTIF.INCIDENCIA,
  titulo: 'Falla caja',
  mensaje: '3B2 · Área: Virtual · Responsable: Misael · Operación',
};
const recIe = {
  tipo: TIPOS_NOTIF.RECOLECCION_CORTE_IE,
  titulo: 'Recolección Garage',
  mensaje: 'Corte Garage pendiente de IE',
};
const recLiq = {
  tipo: TIPOS_NOTIF.RECOLECCION_POST_LIQ,
  titulo: 'Cobro post-liquidación',
};
const vale = {
  tipo: TIPOS_NOTIF.VALE_PENDIENTE,
  titulo: 'Vale pendiente',
};

assert.equal(esNotificacionFormularioIncidencia(incForm), true);
assert.equal(esNotificacionFormularioIncidencia(recIe), false);
assert.equal(esNotificacionFormularioIncidencia(recLiq), false);
assert.equal(esNotificacionFormularioIncidencia(vale), false);

assert.equal(esResponsableIncidencia('ABB', 'Antonio'), true, 'ABB es Antonio');
assert.equal(esResponsableIncidencia('Antonio', 'ABB'), true, 'Antonio es ABB');
assert.equal(esResponsableIncidencia('FJBB', 'Francisco'), true, 'FJBB es Francisco');
assert.equal(esResponsableIncidencia('Francisco', 'FJBB'), true, 'Francisco es FJBB');
assert.equal(esResponsableIncidencia('JLBB', 'Jose Luis'), true, 'JLBB es Jose Luis');
assert.equal(esResponsableIncidencia('AMR', 'Andres'), true, 'AMR es Andres');
assert.equal(esResponsableIncidencia('Misael', 'Misael'), true);
assert.equal(esResponsableIncidencia('ABB', 'Francisco'), false, 'ABB no es Francisco');
assert.equal(esResponsableIncidencia('FJBB', 'Antonio'), false, 'FJBB no es Antonio');
assert.equal(esResponsableIncidencia('Misael', 'Antonio'), false, 'Misael no es Antonio');

assert.equal(notificacionEsDeMiBuzon(incForm, admin), false, 'AMR no ve en Mi buzón lo dirigido a Gonzalo');
assert.equal(notificacionEsDeMiBuzon(incForm, gerente), false, 'gerente no ve en Mi buzón lo dirigido a otro');
assert.equal(notificacionEsDeMiBuzon(incForm, gonzalo), true, 'responsable asignado ve la incidencia');
assert.equal(notificacionEsDeMiBuzon(incForm, cajero), false, 'cajero no asignado no ve la incidencia');
assert.equal(notificacionEsDeMiBuzon(incAntonio, abb), true, 'ABB ve aviso dirigido a Antonio');
assert.equal(notificacionEsDeMiBuzon(incFrancisco, abb), false, 'ABB no ve aviso dirigido a Francisco');
assert.equal(notificacionEsDeMiBuzon(incFrancisco, fjbb), true, 'FJBB ve aviso dirigido a Francisco');
assert.equal(notificacionEsDeMiBuzon(incFrancisco, francisco), true, 'Francisco ve aviso dirigido a Francisco');
assert.equal(notificacionEsDeMiBuzon(incMisael, misael), true, 'Misael ve aviso dirigido a Misael');
assert.equal(notificacionEsDeMiBuzon(incAntonio, misael), false, 'Misael no ve aviso dirigido a Antonio');

assert.equal(notificacionEsDeMiBuzon(recIe, admin), true, 'admin sigue viendo otros tipos en su buzón genérico');

const mixtas = [incForm, recIe, recLiq, vale];
const soloFormAdmin = filtrarNotificacionesFormularioIncidencia(mixtas, admin, { verTodo: true });
assert.equal(soloFormAdmin.length, 1);
assert.equal(soloFormAdmin[0].tipo, TIPOS_NOTIF.INCIDENCIA);

const soloFormGonzalo = filtrarNotificacionesFormularioIncidencia(mixtas, gonzalo);
assert.equal(soloFormGonzalo.length, 1);

const soloFormCajero = filtrarNotificacionesFormularioIncidencia(mixtas, cajero);
assert.equal(soloFormCajero.length, 0);

const avisosAdmins = [incAntonio, incFrancisco, incMisael, incForm];
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, abb).length, 1);
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, abb)[0].titulo, 'Falla Virtual');
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, fjbb).length, 1);
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, fjbb)[0].titulo, 'Falla Abarrotes');
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, misael).length, 1);
assert.equal(filtrarNotificacionesFormularioIncidencia(avisosAdmins, misael)[0].titulo, 'Falla caja');
assert.equal(
  filtrarNotificacionesFormularioIncidencia(avisosAdmins, abb, { verTodo: true }).length,
  4,
  'Ver todo muestra todos los avisos',
);

const ticketAntonio = { responsable: 'Antonio', reportado_por: 'Cajero 3B2', titulo: 'Virtual' };
const ticketFrancisco = { responsable: 'Francisco', reportado_por: 'Cajero 3B5', titulo: 'Abarrotes' };
const ticketMisael = { responsable: 'Misael', reportado_por: 'Cajero 3B2', titulo: 'Caja' };
const ticketGonzalo = { responsable: 'Gonzalo', reportado_por: 'Juan', titulo: 'POS' };
const tickets = [ticketAntonio, ticketFrancisco, ticketMisael, ticketGonzalo];

assert.equal(incidenciaEsDeMiBuzon(ticketAntonio, abb), true);
assert.equal(incidenciaEsDeMiBuzon(ticketFrancisco, abb), false);
assert.equal(incidenciaEsDeMiBuzon(ticketFrancisco, fjbb), true);
assert.equal(incidenciaEsDeMiBuzon(ticketAntonio, fjbb), false);
assert.equal(incidenciaEsDeMiBuzon(ticketMisael, misael), true);
assert.equal(incidenciaEsDeMiBuzon(ticketAntonio, misael), false);
assert.equal(incidenciaEsDeMiBuzon(ticketGonzalo, cajero), true, 'cajero ve el reporte que levantó');
assert.equal(
  incidenciaEsDeMiBuzon({ responsable: 'Misael', reportado_por: 'ABB' }, abb),
  false,
  'admin no ve en Mi buzón un reporte que levantó si va dirigido a otro',
);

assert.deepEqual(
  filtrarIncidenciasMiBuzon(tickets, abb).map((i) => i.titulo),
  ['Virtual'],
);
assert.deepEqual(
  filtrarIncidenciasMiBuzon(tickets, fjbb).map((i) => i.titulo),
  ['Abarrotes'],
);
assert.deepEqual(
  filtrarIncidenciasMiBuzon(tickets, francisco).map((i) => i.titulo),
  ['Abarrotes'],
);
assert.deepEqual(
  filtrarIncidenciasMiBuzon(tickets, misael).map((i) => i.titulo),
  ['Caja'],
);
assert.equal(filtrarIncidenciasMiBuzon(tickets, abb, { verTodo: true }).length, 4);

console.log('buzonUsuario.incidencias.test.mjs ok');
