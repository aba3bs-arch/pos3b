import React, { useEffect, useMemo, useRef, useState } from 'react';
import { etiquetaDepartamento, listarDepartamentos, normalizarDepartamento } from '../lib/departamentos.js';
import {
  PROVEEDOR_CEDIS_NOMBRE,
  aplicaFiltroCatalogoCedis,
  asegurarVinculosCatalogoCedis,
  catCedisDesdeUi,
  departamentoCedisUiDesdeCat,
  esDepartamentoCatalogoCedis,
  filtrarInventarioCatalogoCedis,
  listarDepartamentosCatalogoCedis,
  listarDepartamentosOcultosCedis,
  departamentoFiltroCoincideCedis,
  ocultarDepartamentoCatalogoCedis,
  restaurarDepartamentoCatalogoCedis,
  sincronizarDepartamentosCatalogoCedis,
} from '../lib/catalogoCedis.js';
import {
  COLUMNAS_CATALOGO,
  descargarPlantillaCsv,
  descargarPlantillaExcel,
  exportarCatalogoCsv,
  filtrarFilasPorProveedores,
  importarCatalogoSupabase,
  leerArchivoCatalogo,
  listarProveedoresEnFilas,
  parsearTextoPegado,
} from '../lib/importarCatalogo.js';
import { cargarTodosLosVinculosProveedor } from '../lib/cargarVinculosProveedor.js';
import { vaciarInventario, opcionesVaciado } from '../lib/borrarInventario.js';
import { registrarCambioPrecio, leerProductoInventarioFresco } from '../lib/inventarioMovimientos.js';
import { mensajeErrorColumnasProducto, OPCIONES_IMPUESTO, conImpuesto, impuestoEfectivo, parchePrecioCompraSin, precioCompraSinDeProducto, productoDesdeDb, productoEsFavorito, productoParaGuardar, productoVacio, patchToggleFavoritoSucursal } from '../lib/productoForm.js';
import { codigoOcupadoPorOtro, normalizarCodigosAlt } from '../lib/buscarProductoTexto.js';
import {
  puedeCrearProveedor,
  puedeEditarCatalogoProductos,
  esRolMostradorRestringido,
  puedeVerStockNegativo,
} from '../lib/roles.js';
import { tieneAccionProducto } from '../lib/productosAcciones.js';
import FormularioProducto from '../components/FormularioProducto.jsx';
import MenuPuntos from '../components/MenuPuntos.jsx';
import Icon from '../components/Icon.jsx';
import CampoCodigo from '../components/CampoCodigo.jsx';
import DetalleProducto from '../components/DetalleProducto.jsx';
import ModalAjusteInventario from '../components/ModalAjusteInventario.jsx';
import PortalFlotante from '../components/PortalFlotante.jsx';
import VisorTutorialModal from '../components/VisorTutorialModal.jsx';
import { TUTORIAL_CEDIS } from '../content/tutorialCedis.js';
import ProductoThumb from '../components/ProductoThumb.jsx';
import MoverProductosLote from '../components/MoverProductosLote.jsx';
import { imprimirEtiquetasEstante } from '../lib/impresion.js';
import AjusteInventario from './AjusteInventario.jsx';
import Traspasos from './Traspasos.jsx';
import Preinventario from './Preinventario.jsx';
import HistorialProducto from '../components/HistorialProducto.jsx';
import ConsolidarVentasInventario from '../components/ConsolidarVentasInventario.jsx';
import { etiquetaTienda, esCentralAdmin } from '../constants/sucursales.js';
import { esAlmacenCentral, etiquetaCedisEmpresa, etiquetaStockLista, stockVisible, textoEtiquetaStock } from '../lib/inventarioMultitienda.js';
import { fmtMxn, resumirValorInventario } from '../lib/valorInventario.js';
import { sincronizarFotosCatalogo, tieneFoto } from '../lib/fotosCatalogo.js';
import { productoCoincideBusqueda, productoPorCodigoExacto } from '../lib/buscarProductoTexto.js';
import { filtrarProveedoresPorAmbito, listarProveedoresPorAmbito } from '../lib/proveedoresAmbito.js';

const empty = productoVacio();

const FILTROS_CHIP = {
  tipo: [
    { id: 'todo', label: 'Todo' },
    { id: 'producto', label: 'Producto' },
  ],
  favoritos: [
    { id: 'todo', label: 'Todo' },
    { id: 'si', label: 'Sí' },
    { id: 'no', label: 'No' },
  ],
  existencia: [
    { id: 'todo', label: 'Todo' },
    { id: 'si', label: 'Sí' },
    { id: 'no', label: 'No' },
    { id: 'negativa', label: 'Negativa' },
  ],
  disponible: [
    { id: 'todo', label: 'Todo' },
    { id: 'si', label: 'Sí' },
    { id: 'no', label: 'No' },
  ],
};

const FILTROS_VACIOS = {
  tipo: 'todo',
  favoritos: 'todo',
  existencia: 'todo',
  disponible: 'todo',
  departamento: '',
  proveedor: '',
};

const TITULOS_VISTA = {
  lista: 'Producto',
  alta: 'Nuevo producto',
  editar: 'Editar producto',
  ajustes: 'Ajuste de inventario',
  traspaso: 'Traspasos',
  preinventario: 'Preinventario',
  mover: 'Mover productos',
  etiquetas: 'Etiquetas de estante',
  importexport: 'Importar / Exportar',
  vaciarinventario: 'Vaciar inventario',
  historial: 'Historial del producto',
  precios: 'Administrador de precios',
  eliminar: 'Eliminar productos',
};

export default function Productos({
  supabase,
  inventario,
  inventarioCompleto,
  cargarDatos,
  fusionarProducto,
  user,
  sucursal,
  consolaCentral = false,
  vistaInicial = null,
  destinoTraspasoInicial = null,
  lineasTraspasoInicial = null,
  notasTraspasoInicial = null,
  traspasoIdInicial = null,
  onVistaInicialConsumida,
}) {
  const [vista, setVista] = useState('lista');
  const [permitirTraspasoDesdeRuta, setPermitirTraspasoDesdeRuta] = useState(false);
  const [destinoTraspasoLocal, setDestinoTraspasoLocal] = useState(null);
  const [lineasTraspasoLocal, setLineasTraspasoLocal] = useState(null);
  const [notasTraspasoLocal, setNotasTraspasoLocal] = useState(null);
  const [traspasoIdLocal, setTraspasoIdLocal] = useState(null);
  const [form, setForm] = useState(empty);
  const [q, setQ] = useState('');
  const [proveedores, setProveedores] = useState([]);
  const [vinculos, setVinculos] = useState([]);
  /** Map proveedor_id → Set(producto_id) para filtrar el catálogo. */
  const [productosPorProveedor, setProductosPorProveedor] = useState(() => new Map());
  const [idsConProveedor, setIdsConProveedor] = useState(() => new Set());
  const [nuevoProvId, setNuevoProvId] = useState('');
  const [nuevoSkuProv, setNuevoSkuProv] = useState('');
  const [mostrarNuevoProv, setMostrarNuevoProv] = useState(false);
  const [nuevoProvForm, setNuevoProvForm] = useState({ nombre: '', contacto: '', telefono: '', email: '', notas: '' });
  const [guardandoProv, setGuardandoProv] = useState(false);
  const [importFilas, setImportFilas] = useState([]);
  const [importNombre, setImportNombre] = useState('');
  const [importando, setImportando] = useState(false);
  const [importAviso, setImportAviso] = useState('');
  const [textoPegado, setTextoPegado] = useState('');
  const [importProvSel, setImportProvSel] = useState(() => new Set());
  const [alcanceVaciado, setAlcanceVaciado] = useState('tienda');
  const [motivoVaciado, setMotivoVaciado] = useState('');
  const [vaciando, setVaciando] = useState(false);
  const [productoHistorial, setProductoHistorial] = useState(null);
  const [esEdicionProducto, setEsEdicionProducto] = useState(false);
  const [tickDepartamentos, setTickDepartamentos] = useState(0);
  const [preciosDraft, setPreciosDraft] = useState({});
  const [compraDraft, setCompraDraft] = useState({});
  const [ivaDraft, setIvaDraft] = useState({});
  const [precioFocoId, setPrecioFocoId] = useState(null);
  const [guardandoPrecios, setGuardandoPrecios] = useState(false);
  const [preciosQ, setPreciosQ] = useState('');
  const [preciosDepto, setPreciosDepto] = useState('');
  const [preciosProveedor, setPreciosProveedor] = useState('');
  const preciosBuscarRef = useRef(null);
  const preciosFilaRefs = useRef(new Map());
  const [seleccionEliminar, setSeleccionEliminar] = useState(() => new Set());
  const [etiquetasSel, setEtiquetasSel] = useState(() => new Set());
  const [productoSelId, setProductoSelId] = useState(null);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [filtrosDraft, setFiltrosDraft] = useState(FILTROS_VACIOS);
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [modalAjusteOpen, setModalAjusteOpen] = useState(false);
  const [ajusteConfig, setAjusteConfig] = useState({ modo: 'libre', tipo: 'entrada' });
  const [sincronizandoFotos, setSincronizandoFotos] = useState(false);
  const [progresoFotos, setProgresoFotos] = useState(null);
  const fileImportRef = useRef(null);
  const puedeAltaProveedor = puedeCrearProveedor(user?.rol);
  const puedeVaciarInventario = tieneAccionProducto('prod_vaciar', user?.rol, user?.id);
  const puedeConsolidar = tieneAccionProducto('prod_consolidar', user?.rol, user?.id);
  const puedeEliminarCatalogo = tieneAccionProducto('prod_eliminar', user?.rol, user?.id);
  /** Cajero: consulta de catálogo + ingreso/ajuste, traspasos y preinventario (sin editar productos), salvo privilegio extra. */
  const esCajero = esRolMostradorRestringido(user?.rol);
  const puedeGestionCatalogo = puedeEditarCatalogoProductos(user?.rol) || tieneAccionProducto('prod_alta', user?.rol, user?.id);
  const puedeAjustes = tieneAccionProducto('prod_ajuste', user?.rol, user?.id);
  /** Enviar / recibir traspaso con selector de tiendas (también en MAIN/CEDIS). */
  const puedeTraspasos = tieneAccionProducto('prod_traspaso', user?.rol, user?.id);
  const puedePreinventario = tieneAccionProducto('prod_preinventario', user?.rol, user?.id);
  const verNegativos = puedeVerStockNegativo(user?.rol, user?.id);
  const tiendaLabel = sucursal ? etiquetaTienda(sucursal) : 'MAIN';
  const enCentral = esAlmacenCentral(sucursal);
  const enMain = esCentralAdmin(sucursal);
  /** Estrella de favoritos: tiendas de venta y MAIN (aplica a todas). No CEDIS. */
  const puedeFavoritosUi = puedeGestionCatalogo && !enCentral;
  const labelFavorito = enMain ? 'todas las tiendas' : tiendaLabel;
  const filtroCatalogoCedis = aplicaFiltroCatalogoCedis(sucursal);
  const [proveedorCedisId, setProveedorCedisId] = useState(null);
  const [avisoCatalogoCedis, setAvisoCatalogoCedis] = useState('');
  const [tutorialCedisAbierto, setTutorialCedisAbierto] = useState(false);
  const [mostrarDeptosCedis, setMostrarDeptosCedis] = useState(false);
  const vinculosCedisOnceRef = useRef(false);

  const deptosCedisOcultos = useMemo(
    () => (filtroCatalogoCedis ? listarDepartamentosOcultosCedis() : []),
    [filtroCatalogoCedis, tickDepartamentos],
  );

  const quitarDeptoCedis = async (codigo) => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede editar el catálogo CEDIS.');
    const label = etiquetaDepartamento(codigo);
    const conProd = (inventarioVista || []).filter((p) => departamentoFiltroCoincideCedis(p.cat, codigo)).length;
    const extra = conProd > 0
      ? `\n\nHay ${conProd} producto(s) con ese departamento: dejarán de verse en el catálogo CEDIS (siguen en tiendas).`
      : '';
    if (
      !confirm(
        `¿Quitar «${label}» solo del menú CEDIS?${extra}\n\nNo se borra en las tiendas ni se eliminan productos.`,
      )
    ) {
      return;
    }
    const res = await ocultarDepartamentoCatalogoCedis(codigo, supabase, {
      inventario: inventarioCompleto || inventario || [],
    });
    if (!res.ok) return alert(res.error);
    setTickDepartamentos((n) => n + 1);
    let msg = `Departamento «${label}» quitado de CEDIS. Las tiendas no se afectan.`;
    if (res.aviso) msg += `\n\nNota: ${res.aviso}`;
    alert(msg);
  };

  const restaurarDeptoCedis = async (codigo) => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede editar el catálogo CEDIS.');
    const res = await restaurarDepartamentoCatalogoCedis(codigo, supabase);
    if (!res.ok) return alert(res.error);
    setTickDepartamentos((n) => n + 1);
    let msg = `Departamento «${etiquetaDepartamento(codigo)}» restaurado en CEDIS.`;
    if (res.aviso) msg += `\n\nNota: ${res.aviso}`;
    alert(msg);
  };

  const idsProveedorCedis = useMemo(() => {
    if (!filtroCatalogoCedis || !proveedorCedisId) return null;
    return productosPorProveedor.get(String(proveedorCedisId)) || new Set();
  }, [filtroCatalogoCedis, proveedorCedisId, productosPorProveedor]);

  /** Inventario mostrado en listas CEDIS (no muta el catálogo global). */
  const inventarioVista = useMemo(() => {
    if (!filtroCatalogoCedis) return inventario || [];
    // tickDepartamentos obliga a releer deptos CEDIS después de sincronizar la nube
    // (CUETES y otros extras viven en localStorage y no son estado de React).
    const departamentosCedis = tickDepartamentos >= 0 ? listarDepartamentosCatalogoCedis() : [];
    return filtrarInventarioCatalogoCedis(inventario, {
      idsProveedorCedis,
      exigirProveedor: Boolean(proveedorCedisId),
      departamentos: departamentosCedis,
    });
  }, [filtroCatalogoCedis, inventario, idsProveedorCedis, proveedorCedisId, tickDepartamentos]);

  const chipsExistencia = useMemo(
    () => (verNegativos ? FILTROS_CHIP.existencia : FILTROS_CHIP.existencia.filter((c) => c.id !== 'negativa')),
    [verNegativos],
  );
  const negativosCount = useMemo(() => {
    if (!verNegativos) return 0;
    return (inventarioVista || []).filter((p) => {
      if (Number(p.stock) < 0) return true;
      if (enCentral && Number(p.stock_cedis) < 0) return true;
      return false;
    }).length;
  }, [verNegativos, inventarioVista, enCentral]);
  const resumenInv = useMemo(
    () => (consolaCentral ? resumirValorInventario(inventarioVista) : null),
    [consolaCentral, inventarioVista],
  );

  const departamentos = useMemo(() => {
    if (filtroCatalogoCedis) return listarDepartamentosCatalogoCedis(inventarioVista);
    return listarDepartamentos(inventario);
  }, [filtroCatalogoCedis, inventario, inventarioVista, tickDepartamentos]);

  // CEDIS: fusionar departamentos propios desde la nube (tabla opcional).
  useEffect(() => {
    if (!filtroCatalogoCedis || !supabase) return;
    let cancel = false;
    (async () => {
      const res = await sincronizarDepartamentosCatalogoCedis(supabase);
      if (cancel) return;
      if (res.aviso && !avisoCatalogoCedis) setAvisoCatalogoCedis(res.aviso);
      setTickDepartamentos((n) => n + 1);
    })();
    return () => {
      cancel = true;
    };
  }, [filtroCatalogoCedis, supabase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (vista === 'eliminar' && !puedeEliminarCatalogo) setVista('lista');
  }, [vista, puedeEliminarCatalogo]);

  useEffect(() => {
    if (vista === 'traspaso' && !puedeTraspasos && !permitirTraspasoDesdeRuta) setVista('lista');
  }, [vista, puedeTraspasos, permitirTraspasoDesdeRuta]);

  useEffect(() => {
    if (!vistaInicial) return;
    if (
      vistaInicial === 'traspaso'
      && (tieneAccionProducto('prod_traspaso', user?.rol, user?.id) || traspasoIdInicial)
    ) {
      setPermitirTraspasoDesdeRuta(true);
      setDestinoTraspasoLocal(destinoTraspasoInicial || null);
      setLineasTraspasoLocal(Array.isArray(lineasTraspasoInicial) ? lineasTraspasoInicial : null);
      setNotasTraspasoLocal(notasTraspasoInicial || null);
      setTraspasoIdLocal(traspasoIdInicial || null);
      setVista('traspaso');
    }
    onVistaInicialConsumida?.();
  }, [vistaInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const permitidas = new Set(['lista', 'historial']);
    if (tieneAccionProducto('prod_ajuste', user?.rol, user?.id)) permitidas.add('ajustes');
    if (tieneAccionProducto('prod_traspaso', user?.rol, user?.id)) permitidas.add('traspaso');
    if (tieneAccionProducto('prod_preinventario', user?.rol, user?.id)) permitidas.add('preinventario');
    if (tieneAccionProducto('prod_alta', user?.rol, user?.id)) {
      permitidas.add('alta');
      permitidas.add('editar');
    }
    if (tieneAccionProducto('prod_mover', user?.rol, user?.id)) permitidas.add('mover');
    if (tieneAccionProducto('prod_etiquetas', user?.rol, user?.id)) permitidas.add('etiquetas');
    if (tieneAccionProducto('prod_importar', user?.rol, user?.id)) permitidas.add('importexport');
    if (tieneAccionProducto('prod_vaciar', user?.rol, user?.id)) permitidas.add('vaciarinventario');
    if (tieneAccionProducto('prod_precios', user?.rol, user?.id)) permitidas.add('precios');
    if (tieneAccionProducto('prod_consolidar', user?.rol, user?.id)) permitidas.add('consolidar');
    if (tieneAccionProducto('prod_eliminar', user?.rol, user?.id)) permitidas.add('eliminar');
    if (!permitidas.has(vista)) setVista('lista');
  }, [vista, user?.rol, user?.id]);

  useEffect(() => {
    if (verNegativos) return;
    if (filtros.existencia === 'negativa' || filtrosDraft.existencia === 'negativa') {
      setFiltros((f) => ({ ...f, existencia: 'todo' }));
      setFiltrosDraft((f) => ({ ...f, existencia: 'todo' }));
    }
  }, [verNegativos, filtros.existencia, filtrosDraft.existencia]);

  useEffect(() => {
    if (!supabase) return;
    (async () => {
      const res = await listarProveedoresPorAmbito(supabase, sucursal, { select: 'id, nombre, ambito' });
      if (res.error) {
        const { data } = await supabase.from('proveedores').select('id, nombre').order('nombre');
        setProveedores(filtrarProveedoresPorAmbito(data || [], sucursal));
        return;
      }
      setProveedores(res.data || []);
    })();
  }, [supabase, sucursal]);

  const cargarMapaProveedores = async () => {
    if (!supabase) return;
    const res = await cargarTodosLosVinculosProveedor(supabase);
    if (!res.ok) {
      setProductosPorProveedor(new Map());
      setIdsConProveedor(new Set());
      return;
    }
    const map = new Map();
    const todos = new Set();
    for (const row of res.data || []) {
      const prov = String(row.proveedor_id ?? '').trim();
      const prod = String(row.producto_id ?? '').trim();
      if (!prov || !prod) continue;
      if (!map.has(prov)) map.set(prov, new Set());
      map.get(prov).add(prod);
      todos.add(prod);
    }
    setProductosPorProveedor(map);
    setIdsConProveedor(todos);
  };

  useEffect(() => {
    void cargarMapaProveedores();
  }, [supabase]);

  // CEDIS: vincular deptos del catálogo al proveedor CEDIS LAS 3B (solo proveedor_producto).
  useEffect(() => {
    if (!filtroCatalogoCedis || !supabase) {
      setProveedorCedisId(null);
      setAvisoCatalogoCedis('');
      vinculosCedisOnceRef.current = false;
      return;
    }
    let cancel = false;
    (async () => {
      const base = inventarioCompleto || inventario || [];
      if (!base.length) return;
      if (vinculosCedisOnceRef.current) return;
      vinculosCedisOnceRef.current = true;
      const res = await asegurarVinculosCatalogoCedis(supabase, base);
      if (cancel) return;
      if (!res.ok) {
        setAvisoCatalogoCedis(res.error || 'No se pudieron vincular productos a CEDIS LAS 3B.');
        return;
      }
      setProveedorCedisId(res.proveedorId || null);
      if (res.vinculados > 0) {
        setAvisoCatalogoCedis(
          `Catálogo CEDIS: ${res.vinculados} producto(s) vinculados a «${PROVEEDOR_CEDIS_NOMBRE}».`,
        );
      } else {
        setAvisoCatalogoCedis(
          `Catálogo CEDIS: solo ${listarDepartamentosCatalogoCedis().join(', ')} · proveedor «${PROVEEDOR_CEDIS_NOMBRE}».`,
        );
      }
      await cargarMapaProveedores();
    })();
    return () => {
      cancel = true;
    };
  }, [filtroCatalogoCedis, supabase, inventarioCompleto, inventario]);

  const rows = useMemo(() => {
    const t = q.trim();
    let list = inventarioVista || [];
    if (t) {
      list = list.filter((p) => productoCoincideBusqueda(p, t));
    }
    if (filtros.departamento) {
      list = list.filter((p) =>
        filtroCatalogoCedis
          ? departamentoFiltroCoincideCedis(p.cat, filtros.departamento)
          : String(p.cat || '').toUpperCase() === filtros.departamento.toUpperCase(),
      );
    }
    if (filtros.proveedor === '__ninguno__') {
      list = list.filter((p) => !idsConProveedor.has(String(p.id)));
    } else if (filtros.proveedor) {
      const ids = productosPorProveedor.get(String(filtros.proveedor));
      list = list.filter((p) => ids?.has(String(p.id)));
    }
    if (filtros.favoritos === 'si') list = list.filter((p) => productoEsFavorito(p, sucursal));
    if (filtros.favoritos === 'no') list = list.filter((p) => !productoEsFavorito(p, sucursal));
    if (filtros.existencia === 'si') {
      list = list.filter((p) => {
        if (enCentral) return Number(p.stock_cedis) > 0 || Number(p.stock) > 0;
        return Number(p.stock) > 0;
      });
    }
    if (filtros.existencia === 'no') {
      list = list.filter((p) => {
        if (enCentral) return Number(p.stock_cedis) <= 0 && Number(p.stock) <= 0;
        // Cajero/repartidor: negativo se ve como 0 → entra en “sin existencia”
        if (!verNegativos) return Number(p.stock) <= 0;
        return Number(p.stock) === 0;
      });
    }
    if (filtros.existencia === 'negativa') {
      if (!verNegativos) list = [];
      else {
        list = list.filter((p) => {
          if (Number(p.stock) < 0) return true;
          if (enCentral && Number(p.stock_cedis) < 0) return true;
          return false;
        });
      }
    }
    if (filtros.disponible === 'si') list = list.filter((p) => p.en_venta !== false);
    if (filtros.disponible === 'no') list = list.filter((p) => p.en_venta === false);
    return list;
  }, [inventarioVista, q, filtros, productosPorProveedor, idsConProveedor, enCentral, verNegativos, filtroCatalogoCedis]);

  const rowsPrecios = useMemo(() => {
    const t = preciosQ.trim();
    let list = inventarioVista || [];
    if (t) list = list.filter((p) => productoCoincideBusqueda(p, t));
    if (preciosDepto) {
      list = list.filter((p) =>
        filtroCatalogoCedis
          ? departamentoFiltroCoincideCedis(p.cat, preciosDepto)
          : String(p.cat || '').toUpperCase() === preciosDepto.toUpperCase(),
      );
    }
    if (preciosProveedor === '__ninguno__') {
      list = list.filter((p) => !idsConProveedor.has(String(p.id)));
    } else if (preciosProveedor) {
      const ids = productosPorProveedor.get(String(preciosProveedor));
      list = list.filter((p) => ids?.has(String(p.id)));
    }
    return list;
  }, [inventarioVista, preciosQ, preciosDepto, preciosProveedor, productosPorProveedor, idsConProveedor, filtroCatalogoCedis]);

  const preciosFiltrosActivos = Boolean(preciosQ.trim() || preciosDepto || preciosProveedor);

  useEffect(() => {
    if (vista !== 'precios') return;
    const t = window.setTimeout(() => preciosBuscarRef.current?.focus?.(), 80);
    return () => window.clearTimeout(t);
  }, [vista]);

  useEffect(() => {
    if (vista !== 'precios' || !rowsPrecios.length) return;
    if (rowsPrecios.some((p) => String(p.id) === String(precioFocoId))) return;
    setPrecioFocoId(rowsPrecios[0].id);
  }, [vista, rowsPrecios, precioFocoId]);

  const enfocarProductoPrecios = (productoId) => {
    const id = String(productoId || '');
    window.requestAnimationFrame(() => {
      const el = preciosFilaRefs.current.get(id);
      el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      const input = el?.querySelector?.('input[type="number"]');
      input?.focus?.();
      input?.select?.();
    });
  };

  const irProductoPrecio = (delta) => {
    if (!rowsPrecios.length) return;
    const i = rowsPrecios.findIndex((p) => String(p.id) === String(precioFocoId));
    const j = (i < 0 ? 0 : i) + delta;
    if (j < 0 || j >= rowsPrecios.length) return;
    const next = rowsPrecios[j];
    setPrecioFocoId(next.id);
    enfocarProductoPrecios(next.id);
  };

  const productoSeleccionado = useMemo(() => {
    if (!productoSelId) return rows[0] || inventarioVista?.[0] || null;
    return (inventarioVista || []).find((p) => p.id === productoSelId) || rows[0] || null;
  }, [inventarioVista, productoSelId, rows]);

  useEffect(() => {
    if (!productoSelId && rows[0]) setProductoSelId(rows[0].id);
    else if (productoSelId && !(inventarioVista || []).some((p) => p.id === productoSelId) && rows[0]) {
      setProductoSelId(rows[0].id);
    }
  }, [rows, inventarioVista, productoSelId]);

  const filtrosActivos = useMemo(() => {
    let n = 0;
    if (filtros.favoritos !== 'todo') n += 1;
    if (filtros.existencia !== 'todo') n += 1;
    if (filtros.disponible !== 'todo') n += 1;
    if (filtros.departamento) n += 1;
    if (filtros.proveedor) n += 1;
    return n;
  }, [filtros]);

  const loadVinculos = async (productoId) => {
    if (!supabase || !productoId?.trim()) {
      setVinculos([]);
      return;
    }
    const { data, error } = await supabase
      .from('proveedor_producto')
      .select('id, proveedor_id, producto_id, sku_proveedor, proveedores(nombre)')
      .eq('producto_id', productoId.trim());
    if (error) setVinculos([]);
    else setVinculos(data || []);
  };

  useEffect(() => {
    if (vista === 'lista' && productoSeleccionado?.id) loadVinculos(productoSeleccionado.id);
    else if (form.id) loadVinculos(form.id);
  }, [supabase, form.id, productoSeleccionado?.id, vista]);

  const irLista = () => {
    setVista('lista');
    setForm(empty);
    setEsEdicionProducto(false);
    setProductoHistorial(null);
    setVinculos([]);
  };

  const seleccionarProducto = (p) => {
    setProductoSelId(p.id);
  };

  const editar = (p) => {
    const formDb = productoDesdeDb(p);
    formDb.en_favoritos = productoEsFavorito(p, sucursal);
    if (filtroCatalogoCedis) {
      formDb.cat = departamentoCedisUiDesdeCat(formDb.cat) || formDb.cat || 'CIGARROS';
    }
    setForm(formDb);
    setEsEdicionProducto(true);
    setProductoSelId(p.id);
    setVista('editar');
  };

  const abrirAltaProducto = () => {
    const base = productoVacio();
    if (filtroCatalogoCedis) base.cat = 'CIGARROS';
    setForm(base);
    setEsEdicionProducto(false);
    setVista('alta');
  };

  const verHistorial = (p) => {
    setProductoHistorial(p);
    setProductoSelId(p.id);
    setVista('historial');
  };

  const abrirAjusteDesdeModal = (cfg) => {
    setAjusteConfig({
      modo: cfg.modo || 'libre',
      tipo: cfg.tipo || 'entrada',
      departamento: cfg.departamento || null,
      departamentos: cfg.departamentos || [],
      borrador: cfg.borrador || null,
    });
    setVista('ajustes');
  };

  const aplicarFiltros = () => {
    setFiltros({ ...filtrosDraft });
    setMostrarFiltros(false);
  };

  const limpiarFiltros = () => {
    setFiltrosDraft(FILTROS_VACIOS);
    setFiltros(FILTROS_VACIOS);
  };

  const toggleFavorito = async (p) => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede editar productos.');
    if (!supabase || !p?.id) return;
    if (esAlmacenCentral(sucursal)) {
      return alert(
        'CEDIS es centro de distribución (sin favoritos de caja).\n\n'
        + 'Desde MAIN puedes marcar favorito para todas las tiendas.\n'
        + 'En una sucursal, el favorito es solo de esa caja.\n'
        + 'Venta en Ruta: el POS muestra los artículos de la carga del camión.',
      );
    }
    const patch = patchToggleFavoritoSucursal(p, sucursal);
    // UI inmediata (optimista)
    fusionarProducto?.({ ...p, ...patch });

    const {
      esErrorColumnaFavoritosSucursales,
      marcarFavoritosSucursalesColumnaAusente,
      marcarFavoritosSucursalesColumnaOk,
      guardarFavoritosSucursalesLocal,
      limpiarFavoritosSucursalesLocal,
    } = await import('../lib/favoritosSucursalesPersistencia.js');

    let { error } = await supabase.from('productos').update(patch).eq('id', p.id);
    if (error && esErrorColumnaFavoritosSucursales(error)) {
      marcarFavoritosSucursalesColumnaAusente();
      guardarFavoritosSucursalesLocal(p.id, patch.favoritos_sucursales);
      const retry = await supabase.from('productos').update({ en_favoritos: patch.en_favoritos }).eq('id', p.id);
      error = retry.error;
      if (!error) {
        if (enMain) {
          alert(
            patch.en_favoritos
              ? 'Favorito aplicado a todas las tiendas (respaldo local; falta columna en Supabase).'
              : 'Favorito quitado en todas las tiendas (respaldo local).',
          );
        }
        return;
      }
    } else if (!error) {
      marcarFavoritosSucursalesColumnaOk();
      limpiarFavoritosSucursalesLocal(p.id);
      if (enMain) {
        alert(
          patch.en_favoritos
            ? 'Favorito cargado a todas las sucursales de venta.'
            : 'Favorito quitado en todas las sucursales de venta.',
        );
      }
      return;
    }
    if (error) {
      // Revertir optimista
      fusionarProducto?.(p);
      const aviso = mensajeErrorColumnasProducto(error);
      return alert(aviso || error.message);
    }
  };

  const vincularProveedor = async (provId, sku) => {
    if (!supabase || !productoSeleccionado?.id) return;
    const { error } = await supabase.from('proveedor_producto').insert([
      { proveedor_id: provId, producto_id: productoSeleccionado.id, sku_proveedor: sku?.trim() || null },
    ]);
    if (error) return alert(error.message);
    loadVinculos(productoSeleccionado.id);
    void cargarMapaProveedores();
  };

  const quitarVinculo = async (vinculoId) => {
    if (!supabase) return;
    await supabase.from('proveedor_producto').delete().eq('id', vinculoId);
    if (productoSeleccionado?.id) loadVinculos(productoSeleccionado.id);
    void cargarMapaProveedores();
  };

  const guardar = async () => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede crear ni editar productos.');
    if (!supabase) return;
    let productoDb = (inventarioCompleto || inventario).find((p) => p.id === form.id);
    if (form.id?.trim()) {
      const fresco = await leerProductoInventarioFresco(supabase, form.id.trim());
      if (fresco.ok) productoDb = fresco.producto;
    }
    const formGuardar = filtroCatalogoCedis
      ? { ...form, cat: catCedisDesdeUi(form.cat) }
      : form;
    if (filtroCatalogoCedis && !esDepartamentoCatalogoCedis(formGuardar.cat)) {
      return alert('En CEDIS elige un departamento del catálogo CEDIS (o crea uno nuevo).');
    }
    const payload = productoParaGuardar(formGuardar, { productoDb, sucursal });
    if (!payload.id || !payload.nombre) return alert('Código y nombre son obligatorios');
    const catalogo = inventarioCompleto || inventario || [];
    for (const alt of normalizarCodigosAlt(payload.codigos_alt)) {
      const choque = codigoOcupadoPorOtro(catalogo, alt, payload.id);
      if (choque.ocupado) {
        return alert(
          `El código alterno «${alt}» ya pertenece a «${choque.producto?.nombre || choque.producto?.id}»` +
            (choque.como === 'id' ? ' (código principal).' : ' (código alterno).'),
        );
      }
    }
    const choqueId = codigoOcupadoPorOtro(catalogo, payload.id, esEdicionProducto ? payload.id : null);
    if (!esEdicionProducto && choqueId.ocupado) {
      return alert(
        `El código «${payload.id}» ya está en «${choqueId.producto?.nombre || choqueId.producto?.id}».`,
      );
    }
    let { data: saved, error } = await supabase.from('productos').upsert([payload]).select('*').single();
    if (error && String(error.message || '').includes('favoritos_sucursales')) {
      const {
        esErrorColumnaFavoritosSucursales,
        marcarFavoritosSucursalesColumnaAusente,
        guardarFavoritosSucursalesLocal,
      } = await import('../lib/favoritosSucursalesPersistencia.js');
      if (esErrorColumnaFavoritosSucursales(error)) {
        marcarFavoritosSucursalesColumnaAusente();
        if (payload.favoritos_sucursales) {
          guardarFavoritosSucursalesLocal(payload.id, payload.favoritos_sucursales);
        }
      }
      const { favoritos_sucursales: _omitFav, ...sinFavMap } = payload;
      const retryFav = await supabase.from('productos').upsert([sinFavMap]).select('*').single();
      if (!retryFav.error) {
        saved = { ...retryFav.data, favoritos_sucursales: payload.favoritos_sucursales || {} };
        error = null;
      } else {
        error = retryFav.error;
      }
    } else if (!error && payload.id) {
      const { marcarFavoritosSucursalesColumnaOk, limpiarFavoritosSucursalesLocal } = await import(
        '../lib/favoritosSucursalesPersistencia.js'
      );
      marcarFavoritosSucursalesColumnaOk();
      limpiarFavoritosSucursalesLocal(payload.id);
    }
    if (error && String(error.message || '').includes('codigos_alt')) {
      const { codigos_alt: _omit, ...sinAlt } = payload;
      const retry = await supabase.from('productos').upsert([sinAlt]).select('*').single();
      if (!retry.error) {
        alert(
          'Guardado sin códigos alternos: falta la columna en Supabase.\nEjecuta: supabase/fix_productos_codigos_alt.sql',
        );
        saved = retry.data;
        error = null;
      } else {
        error = retry.error;
      }
    }
    if (error) {
      const aviso = mensajeErrorColumnasProducto(error);
      return alert(aviso || error.message);
    }
    alert('Guardado. Catálogo actualizado para todas las tiendas; inventario aplicado a ' + tiendaLabel + '.');
    const row = saved || payload;
    fusionarProducto?.(row);
    setProductoSelId(row.id);
    setQ(String(row.id));
    setFiltros(FILTROS_VACIOS);
    setFiltrosDraft(FILTROS_VACIOS);
    if (typeof cargarDatos === 'function') await cargarDatos();
    irLista();
  };

  const eliminar = async (id) => {
    if (!supabase) return;
    if (!puedeEliminarCatalogo) return alert('No tienes privilegio para eliminar productos del catálogo.');
    if (!confirm('¿Eliminar producto del catálogo global? Desaparecerá en todas las tiendas.')) return;
    const { error } = await supabase.from('productos').delete().eq('id', id);
    if (error) return alert(error.message);
    cargarDatos();
    setSeleccionEliminar((prev) => {
      const n = new Set(prev);
      n.delete(id);
      return n;
    });
  };

  const eliminarSeleccionados = async () => {
    if (!puedeEliminarCatalogo) return alert('No tienes privilegio para eliminar productos del catálogo.');
    const ids = [...seleccionEliminar];
    if (!ids.length) return alert('Marca al menos un producto.');
    if (!confirm(`¿Eliminar ${ids.length} producto(s) del catálogo global? Desaparecerán en todas las tiendas.`)) return;
    for (const id of ids) {
      const { error } = await supabase.from('productos').delete().eq('id', id);
      if (error) return alert(`${id}: ${error.message}`);
    }
    setSeleccionEliminar(new Set());
    cargarDatos();
    alert('Productos eliminados.');
  };

  const toggleSelEliminar = (id) => {
    setSeleccionEliminar((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleEtiqueta = (id) => {
    setEtiquetasSel((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const imprimirEtiquetas = () => {
    const ids = etiquetasSel.size ? [...etiquetasSel] : rows.map((p) => p.id);
    const productos = inventario.filter((p) => ids.includes(p.id));
    if (!productos.length) return alert('No hay productos para imprimir.');
    imprimirEtiquetasEstante(productos, { sucursal });
  };

  const initPreciosDraft = () => {
    const venta = {};
    const compra = {};
    const iva = {};
    for (const p of inventario) {
      venta[p.id] = String(Number(p.precio || 0).toFixed(2));
      compra[p.id] = precioCompraSinDeProducto(p).toFixed(2);
      iva[p.id] = String(impuestoEfectivo(p.impuesto));
    }
    setPreciosDraft(venta);
    setCompraDraft(compra);
    setIvaDraft(iva);
    setPrecioFocoId(null);
    setPreciosQ('');
    setPreciosDepto('');
    setPreciosProveedor('');
  };

  const guardarPrecios = async () => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede cambiar precios.');
    if (!supabase) return;
    const porId = new Map();
    for (const p of inventario) {
      const ventaTxt = preciosDraft[p.id];
      if (ventaTxt != null && String(ventaTxt).trim() !== '') {
        const n = Number(ventaTxt);
        if (!Number.isFinite(n) || n < 0) return alert(`Precio de venta inválido en ${p.nombre || p.id}.`);
        if (n !== Number(p.precio)) porId.set(p.id, { ...(porId.get(p.id) || { p }), p, venta: n });
      }
      const compraTxt = compraDraft[p.id];
      if (compraTxt != null && String(compraTxt).trim() !== '') {
        const n = Number(compraTxt);
        if (!Number.isFinite(n) || n < 0) return alert(`Precio de compra inválido en ${p.nombre || p.id}.`);
        const compra = Math.round(n * 100) / 100;
        if (compra !== precioCompraSinDeProducto(p)) {
          porId.set(p.id, { ...(porId.get(p.id) || { p }), p, compra });
        }
      }
      const ivaTxt = ivaDraft[p.id];
      if (ivaTxt != null && String(ivaTxt).trim() !== '') {
        const n = Number(ivaTxt);
        if (!Number.isFinite(n) || n < 0) return alert(`IVA inválido en ${p.nombre || p.id}.`);
        if (n !== impuestoEfectivo(p.impuesto)) {
          porId.set(p.id, { ...(porId.get(p.id) || { p }), p, iva: n });
        }
      }
    }
    const cambios = [...porId.values()];
    const nVenta = cambios.filter((c) => c.venta != null).length;
    const nCompra = cambios.filter((c) => c.compra != null).length;
    const nIva = cambios.filter((c) => c.iva != null).length;
    if (!nVenta && !nCompra && !nIva) return alert('No hay cambios de precio.');
    const partes = [];
    if (nVenta) partes.push(`${nVenta} precio(s) de venta`);
    if (nCompra) partes.push(`${nCompra} precio(s) de compra`);
    if (nIva) partes.push(`${nIva} IVA`);
    if (!confirm(`¿Actualizar ${partes.join(' y ')}? El precio de caja cambia si mueves el IVA o el precio de venta. La compra sin impuestos no lo mueve sola.`)) return;
    setGuardandoPrecios(true);
    for (const { p, venta, compra, iva } of cambios) {
      const sin = compra != null ? compra : precioCompraSinDeProducto(p);
      const patch = {};
      if (compra != null || iva != null) {
        const costo = parchePrecioCompraSin(p, sin, {
          impuesto: iva != null ? iva : undefined,
          ventaCon: venta != null ? venta : null,
        });
        if (!costo) {
          setGuardandoPrecios(false);
          return alert(`Precio de compra inválido en ${p.nombre || p.id}.`);
        }
        Object.assign(patch, costo);
      }
      if (venta != null) patch.precio = venta;
      const { error } = await supabase.from('productos').update(patch).eq('id', p.id);
      if (error) {
        setGuardandoPrecios(false);
        return alert(error.message);
      }
      const precioCaja = patch.precio != null ? Number(patch.precio) : null;
      if (precioCaja != null && precioCaja !== Number(p.precio)) {
        await registrarCambioPrecio(supabase, {
          producto_id: p.id,
          producto_nombre: p.nombre || p.id,
          precio_antes: Number(p.precio) || 0,
          precio_despues: precioCaja,
          motivo: iva != null && venta == null
            ? `IVA ${impuestoEfectivo(p.impuesto)}% → ${iva}% · precio de caja $${Number(p.precio || 0).toFixed(2)} → $${precioCaja.toFixed(2)}`
            : undefined,
          usuario: user?.nombre || '—',
          sucursal,
        });
      }
      if (compra != null) {
        const antes = precioCompraSinDeProducto(p);
        await registrarCambioPrecio(supabase, {
          producto_id: p.id,
          producto_nombre: p.nombre || p.id,
          precio_antes: antes,
          precio_despues: compra,
          motivo: `Precio de compra sin impuestos $${antes.toFixed(2)} → $${compra.toFixed(2)}`,
          usuario: user?.nombre || '—',
          sucursal,
        });
      }
    }
    setGuardandoPrecios(false);
    cargarDatos();
    alert('Precios actualizados.');
  };

  const proveedoresEnImport = useMemo(() => listarProveedoresEnFilas(importFilas), [importFilas]);

  const importFilasFiltradas = useMemo(() => {
    // Sin columna proveedor: importa todo el archivo
    if (!proveedoresEnImport.length) return importFilas;
    // Con proveedores: solo los marcados (vacío = ninguno)
    if (importProvSel.size === 0) return [];
    return filtrarFilasPorProveedores(importFilas, [...importProvSel]);
  }, [importFilas, importProvSel, proveedoresEnImport.length]);

  const prepararImportFilas = (filas, origenLabel) => {
    setImportFilas(filas);
    setImportNombre(origenLabel || '');
    const provs = listarProveedoresEnFilas(filas);
    if (provs.length) {
      setImportProvSel(new Set(provs.map((p) => p.nombre)));
      setImportAviso(
        `Listo: ${filas.length} producto(s) · ${provs.length} proveedor(es) detectado(s). Elige cuáles migrar y confirma.`,
      );
    } else {
      setImportProvSel(new Set());
      setImportAviso(
        `Listo: ${filas.length} producto(s). No hay columna «proveedor»; se importan al inventario sin vincular. Puedes agregar la columna y volver a cargar.`,
      );
    }
  };

  const elegirArchivoImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportAviso('Leyendo archivo…');
    const r = await leerArchivoCatalogo(file);
    e.target.value = '';
    if (!r.ok) {
      setImportFilas([]);
      setImportNombre('');
      setImportAviso('');
      setImportProvSel(new Set());
      return alert(r.error);
    }
    prepararImportFilas(r.filas, file.name);
  };

  const confirmarImport = async () => {
    if (!puedeGestionCatalogo) return alert('Tu rol no puede importar el catálogo.');
    if (!importFilas.length) return alert('No hay filas para importar.');
    const filas = importFilasFiltradas;
    if (!filas.length) return alert('No hay productos con los proveedores seleccionados.');
    const filtro = proveedoresEnImport.length ? [...importProvSel] : null;
    const msgFiltro = filtro?.length
      ? `\nProveedores (${filtro.length}): ${filtro.slice(0, 8).join(', ')}${filtro.length > 8 ? '…' : ''}`
      : '';
    if (!confirm(`¿Importar ${filas.length} producto(s) a la tienda ${sucursal || 'MAIN'}?${msgFiltro}\n\nSi el proveedor no existe en el POS, se crea y se vincula.`)) return;
    setImportando(true);
    const r = await importarCatalogoSupabase(supabase, importFilas, {
      sucursal,
      proveedoresFiltro: filtro,
    });
    setImportando(false);
    if (!r.ok) return alert(r.error);
    alert(r.mensaje || `Catálogo importado: ${r.count} producto(s).`);
    setImportFilas([]);
    setImportNombre('');
    setTextoPegado('');
    setImportAviso('');
    setImportProvSel(new Set());
    cargarDatos();
  };

  const pegarDesdePortapapeles = () => {
    const r = parsearTextoPegado(textoPegado);
    if (!r.ok) return alert(r.error);
    prepararImportFilas(r.filas, 'Pegado desde Excel');
  };

  const opcionesVaciadoTienda = useMemo(() => opcionesVaciado(sucursal), [sucursal]);

  const ejecutarVaciado = async () => {
    if (!puedeVaciarInventario) return alert('No tienes privilegio para vaciar inventario.');
    const nProds = inventarioCompleto?.length || inventario.length;
    const opcion = opcionesVaciadoTienda.find((o) => o.id === alcanceVaciado);
    const msg =
      alcanceVaciado === 'global'
        ? `¿VACIAR inventario de TODAS las sucursales (${nProds} producto(s))?\n\nSe pondrá en CERO el CEDIS central y el piso de ${tiendaLabel} y de todas las demás tiendas.\nEsta acción no se puede deshacer.`
        : alcanceVaciado === 'cedis'
          ? `¿Vaciar ${opcion?.label} en ${nProds} producto(s)?\n\nNo se modifica el piso de ${tiendaLabel} ni de otras tiendas.`
          : `¿Vaciar inventario de «${tiendaLabel}»?\n\nAlcance: ${opcion?.label}\nProductos: ${nProds}\n\nSolo afecta el inventario de esta tienda.`;
    if (!confirm(msg)) return;
    if (
      alcanceVaciado === 'global' &&
      !confirm(`Confirma de nuevo: se pondrá en CERO el stock en CEDIS, ${tiendaLabel} y TODAS las tiendas.`)
    ) {
      return;
    }
    setVaciando(true);
    const r = await vaciarInventario(supabase, {
      inventarioCompleto: inventarioCompleto || inventario,
      sucursal,
      alcance: alcanceVaciado,
      usuario: user?.nombre,
      motivo: motivoVaciado,
      rol: user?.rol,
    });
    setVaciando(false);
    if (!r.ok) return alert(r.error);
    alert(
      alcanceVaciado === 'global'
        ? r.mensaje
        : `${r.mensaje}\nTienda: ${tiendaLabel}`,
    );
    cargarDatos();
    setMotivoVaciado('');
  };

  const sinFotoCount = useMemo(
    () => (inventarioCompleto || inventario || []).filter((p) => !tieneFoto(p)).length,
    [inventario, inventarioCompleto],
  );

  const jalarFotosInternet = async () => {
    const base = inventarioCompleto || inventario || [];
    const pendientes = base.filter((p) => !tieneFoto(p));
    if (!pendientes.length) return alert('Todos los productos ya tienen foto (o no hay catálogo).');
    if (
      !confirm(
        `¿Buscar fotos en internet para ${pendientes.length} producto(s) sin imagen?\n\n` +
          'Usa Open Food Facts (código y nombre). Puede tardar varios minutos; no cierres esta pestaña.',
      )
    ) {
      return;
    }
    setSincronizandoFotos(true);
    setProgresoFotos({ actual: 0, total: pendientes.length, actualizados: 0, sinFoto: 0 });
    const r = await sincronizarFotosCatalogo(supabase, base, {
      soloSinFoto: true,
      delayMs: 300,
      onProgress: (p) => setProgresoFotos(p),
    });
    setSincronizandoFotos(false);
    setProgresoFotos(null);
    if (!r.ok) return alert(r.error);
    alert(r.mensaje);
    cargarDatos();
  };

  const menuItems = [
    ...(tieneAccionProducto('prod_alta', user?.rol, user?.id)
      ? [{ id: 'alta', label: 'Nuevo producto', icon: 'plus', onClick: abrirAltaProducto }]
      : []),
    ...(tieneAccionProducto('prod_ajuste', user?.rol, user?.id)
      ? [{ id: 'ajustes', label: 'Ajuste de inventario', icon: 'refresh', onClick: () => setModalAjusteOpen(true) }]
      : []),
    ...(tieneAccionProducto('prod_traspaso', user?.rol, user?.id)
      ? [{ id: 'traspaso', label: 'Traspasos', icon: 'truck', onClick: () => setVista('traspaso') }]
      : []),
    ...(tieneAccionProducto('prod_preinventario', user?.rol, user?.id)
      ? [{ id: 'preinventario', label: 'Preinventario', icon: 'package', onClick: () => setVista('preinventario') }]
      : []),
    ...(tieneAccionProducto('prod_mover', user?.rol, user?.id)
      ? [{ id: 'mover', label: 'Mover productos (proveedor / depto)', icon: 'refresh', onClick: () => setVista('mover') }]
      : []),
    ...(tieneAccionProducto('prod_etiquetas', user?.rol, user?.id)
      ? [{ id: 'etiquetas', label: 'Imprimir etiquetas', icon: 'print', onClick: () => { setEtiquetasSel(new Set()); setVista('etiquetas'); } }]
      : []),
    ...(tieneAccionProducto('prod_importar', user?.rol, user?.id)
      ? [{ id: 'importexport', label: 'Importar archivo .xls', icon: 'download', onClick: () => setVista('importexport') }]
      : []),
    ...(tieneAccionProducto('prod_exportar', user?.rol, user?.id)
      ? [{ id: 'exportar', label: 'Exportar productos', icon: 'download', onClick: () => exportarCatalogoCsv(inventario) }]
      : []),
    ...(tieneAccionProducto('prod_fotos', user?.rol, user?.id)
      ? [{
          id: 'fotos',
          label: sincronizandoFotos
            ? `Jalar fotos… ${progresoFotos ? `${progresoFotos.actual}/${progresoFotos.total}` : ''}`
            : `Jalar fotos de internet${sinFotoCount ? ` (${sinFotoCount})` : ''}`,
          icon: 'camera',
          onClick: () => {
            if (!sincronizandoFotos) jalarFotosInternet();
          },
        }]
      : []),
    ...(tieneAccionProducto('prod_vaciar', user?.rol, user?.id)
      ? [{ id: 'vaciarinventario', label: `Vaciar inventario · ${tiendaLabel}`, icon: 'trash', onClick: () => setVista('vaciarinventario') }]
      : []),
    ...(tieneAccionProducto('prod_precios', user?.rol, user?.id)
      ? [{ id: 'precios', label: 'Administrador de precios', icon: 'dollar', onClick: () => { initPreciosDraft(); setVista('precios'); } }]
      : []),
    ...(tieneAccionProducto('prod_consolidar', user?.rol, user?.id)
      ? [{ id: 'consolidar', label: 'Inventario vs ventas del día', icon: 'refresh', onClick: () => setVista('consolidar') }]
      : []),
    ...(verNegativos
      ? [
          {
            id: 'negativos',
            label: negativosCount > 0 ? `Inventario negativo (${negativosCount})` : 'Inventario negativo',
            icon: 'package',
            onClick: () => {
              const next = { ...FILTROS_VACIOS, existencia: 'negativa' };
              setFiltros(next);
              setFiltrosDraft(next);
              setQ('');
              setMostrarFiltros(false);
              setVista('lista');
            },
          },
        ]
      : []),
    ...(tieneAccionProducto('prod_eliminar', user?.rol, user?.id)
      ? [{ id: 'eliminar', label: 'Eliminar productos', icon: 'trash', onClick: () => { setSeleccionEliminar(new Set()); setVista('eliminar'); } }]
      : []),
  ];

  const tablaProductos = (opts = {}) => {
    const { selectable, onSelect, selected, onRowClick, showActions = true } = opts;
    const colCount = 5 + (enCentral ? 1 : 0) + (selectable ? 1 : 0) + (showActions ? 1 : 0);
    return (
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              {selectable && <th style={{ width: 36 }} />}
              <th>Código</th>
              <th>Nombre</th>
              <th>Precio</th>
              <th>Piso ({tiendaLabel})</th>
              {enCentral && <th>{etiquetaCedisEmpresa()}</th>}
              <th>Cat.</th>
              {showActions && <th />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="muted">
                  Sin productos. Usa el menú ⋮ para dar de alta o importar.
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr key={p.id} onClick={onRowClick ? () => onRowClick(p) : undefined} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                  {selectable && (
                    <td>
                      <input type="checkbox" checked={selected?.has(p.id)} onChange={() => onSelect?.(p.id)} onClick={(e) => e.stopPropagation()} />
                    </td>
                  )}
                  <td>
                    <div>{p.id}</div>
                    {normalizarCodigosAlt(p.codigos_alt).length > 0 && (
                      <div className="muted" style={{ fontSize: '0.72rem', marginTop: 2 }}>
                        + {normalizarCodigosAlt(p.codigos_alt).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td>{p.nombre}</td>
                  <td>${Math.round(Number(p.precio) || 0)}</td>
                  <td style={verNegativos && Number(p.stock) < 0 ? { color: 'var(--brand-red)', fontWeight: 700 } : undefined}>
                    {stockVisible(p.stock, verNegativos)}
                  </td>
                  {enCentral && (
                    <td style={verNegativos && Number(p.stock_cedis) < 0 ? { color: 'var(--brand-red)', fontWeight: 700 } : undefined}>
                      {stockVisible(p.stock_cedis, verNegativos)}
                    </td>
                  )}
                  <td>{etiquetaDepartamento(p.cat)}</td>
                  {showActions && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-ghost" style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }} onClick={() => verHistorial(p)}>
                        Historial
                      </button>
                      {puedeGestionCatalogo && (
                        <button type="button" className="btn btn-ghost" style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }} onClick={() => editar(p)}>
                          Editar
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className={vista === 'lista' ? 'prod-page' : undefined} style={vista === 'lista' ? undefined : { display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="productos-toolbar">
        <div>
          <h2>
            {vista === 'ajustes'
              ? ajusteConfig.modo === 'masivo' && ajusteConfig.tipo === 'retiro'
                ? 'Retiro de inventario'
                : ajusteConfig.modo === 'masivo'
                  ? 'Ingreso de inventarios'
                  : 'Ajuste de inventario'
              : vista === 'vaciarinventario'
                ? `Vaciar inventario · ${tiendaLabel}`
                : TITULOS_VISTA[vista] || 'Productos'}
          </h2>
          {vista === 'lista' && (
            <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
              {filtroCatalogoCedis ? inventarioVista.length : inventario.length} producto(s)
              {filtroCatalogoCedis
                ? ` · catálogo CEDIS · ${PROVEEDOR_CEDIS_NOMBRE}`
                : <> · piso en <strong>{tiendaLabel}</strong></>}
              {enCentral && !filtroCatalogoCedis && ' · CEDIS central en MAIN'}
              {consolaCentral && resumenInv && (
                <>
                  {' · '}
                  <strong>{resumenInv.unidades.toLocaleString('es-MX')}</strong> u · {fmtMxn(resumenInv.valorVenta)}
                  {resumenInv.skusConStock > 0 ? (
                    <span className="muted"> ({resumenInv.skusConStock} con stock)</span>
                  ) : (
                    <span className="muted"> (0 con stock positivo)</span>
                  )}
                  {negativosCount > 0 && (
                    <span style={{ color: 'var(--brand-red)', fontWeight: 600 }}>
                      {' '}
                      · {negativosCount} negativo{negativosCount === 1 ? '' : 's'}
                    </span>
                  )}
                </>
              )}
            </p>
          )}
          {filtroCatalogoCedis && avisoCatalogoCedis && (
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.78rem' }}>
              {avisoCatalogoCedis}
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {filtroCatalogoCedis && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.82rem' }}
              onClick={() => setMostrarDeptosCedis((v) => !v)}
              title="Quitar o restaurar departamentos solo en CEDIS"
            >
              <Icon name="settings" size={16} />
              Departamentos CEDIS
            </button>
          )}
          {filtroCatalogoCedis && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.82rem' }}
              onClick={() => setTutorialCedisAbierto(true)}
              title="Tutorial de uso de CEDIS"
            >
              <Icon name="help" size={16} />
              Ver tutorial CEDIS
            </button>
          )}
          {vista !== 'lista' && (
            <button type="button" className="btn btn-ghost" onClick={irLista}>
              <Icon name="home" size={16} />
              Volver al catálogo
            </button>
          )}
          {vista === 'lista' && productoSeleccionado && puedeGestionCatalogo && (
            <button type="button" className="btn btn-ghost" onClick={() => editar(productoSeleccionado)} title="Editar producto">
              <Icon name="settings" size={16} />
              Editar
            </button>
          )}
          {vista === 'lista' && verNegativos && (
            <button
              type="button"
              className={filtros.existencia === 'negativa' ? 'btn btn-primary' : 'btn btn-ghost'}
              title="Solo productos con inventario teórico negativo"
              onClick={() => {
                if (filtros.existencia === 'negativa') {
                  setFiltros(FILTROS_VACIOS);
                  setFiltrosDraft(FILTROS_VACIOS);
                  return;
                }
                const next = { ...FILTROS_VACIOS, existencia: 'negativa' };
                setFiltros(next);
                setFiltrosDraft(next);
                setQ('');
                setMostrarFiltros(false);
              }}
              style={negativosCount > 0 && filtros.existencia !== 'negativa' ? { borderColor: 'var(--brand-red)', color: 'var(--brand-red)' } : undefined}
            >
              Negativos{negativosCount > 0 ? ` (${negativosCount})` : ''}
            </button>
          )}
          {menuItems.length > 0 && <MenuPuntos items={menuItems} />}
          {esCajero && !tieneAccionProducto('prod_alta', user?.rol, user?.id) && (
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              Catálogo solo consulta · sí a ingreso, traspasos y preinventario
            </span>
          )}
        </div>
      </div>

      {filtroCatalogoCedis && mostrarDeptosCedis && (
        <div
          className="card"
          style={{
            margin: vista === 'lista' ? '0 0 0.75rem' : undefined,
            borderLeft: '4px solid var(--brand-blue)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0, color: 'var(--brand-blue)', fontSize: '1rem' }}>Departamentos CEDIS</h3>
              <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.82rem' }}>
                <strong>Quitar de CEDIS</strong> solo oculta el departamento en el almacén.
                No se borra en tiendas ni se eliminan productos.
              </p>
            </div>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => setMostrarDeptosCedis(false)}>
              Cerrar
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.75rem' }}>
            {departamentos.map((d) => (
              <span
                key={d}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.3rem 0.45rem',
                  borderRadius: 8,
                  background: 'rgba(13,71,161,0.08)',
                  border: '1px solid rgba(13,71,161,0.25)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                }}
              >
                {etiquetaDepartamento(d)}
                {puedeGestionCatalogo && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '0.1rem 0.35rem', fontSize: '0.75rem', color: 'var(--brand-red)' }}
                    title="Quitar solo de CEDIS"
                    onClick={() => void quitarDeptoCedis(d)}
                  >
                    Quitar
                  </button>
                )}
              </span>
            ))}
          </div>
          {deptosCedisOcultos.length > 0 && (
            <div style={{ marginTop: '0.85rem' }}>
              <p className="muted" style={{ margin: '0 0 0.4rem', fontSize: '0.8rem', fontWeight: 700 }}>
                Ocultos en CEDIS ({deptosCedisOcultos.length})
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {deptosCedisOcultos.map((d) => (
                  <span
                    key={d}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.3rem 0.45rem',
                      borderRadius: 8,
                      background: 'rgba(0,0,0,0.04)',
                      border: '1px solid var(--border)',
                      fontSize: '0.85rem',
                    }}
                  >
                    {etiquetaDepartamento(d)}
                    {puedeGestionCatalogo && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '0.1rem 0.4rem', fontSize: '0.75rem' }}
                        onClick={() => void restaurarDeptoCedis(d)}
                      >
                        Restaurar
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {sincronizandoFotos && progresoFotos && (
        <div
          className="card"
          style={{
            margin: vista === 'lista' ? '0 0 0.75rem' : undefined,
            padding: '0.65rem 0.85rem',
            borderTop: '3px solid var(--brand-blue)',
            fontSize: '0.88rem',
          }}
        >
          Buscando fotos en internet… <strong>{progresoFotos.actual}</strong> / {progresoFotos.total}
          {' · '}encontradas {progresoFotos.actualizados}
          {progresoFotos.nombre ? (
            <span className="muted"> · {String(progresoFotos.nombre).slice(0, 48)}</span>
          ) : null}
        </div>
      )}

      {vista === 'lista' && (
        <div className="prod-master">
          <aside className="prod-lista-panel">
            <div className="prod-lista-toolbar">
              <div className="prod-search-row" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: '1 1 160px', minWidth: 0 }}>
                  <Icon name="search" size={16} />
                  <CampoCodigo
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onEscanear={(codigo) => {
                      const c = String(codigo || '').trim();
                      setFiltros(FILTROS_VACIOS);
                      setFiltrosDraft(FILTROS_VACIOS);
                      const exacto = productoPorCodigoExacto(inventario, c);
                      if (exacto) {
                        setQ(String(exacto.id));
                        seleccionarProducto(exacto);
                        return;
                      }
                      setQ(c);
                      alert(`No se encontró el producto con código ${c} en el catálogo.`);
                    }}
                    beepAlEnter
                    placeholder="Buscar o escanear con cámara…"
                    tituloCamara="Buscar producto en catálogo"
                    inputStyle={{ flex: 1, minWidth: 0 }}
                  />
                </div>
                <button
                  type="button"
                  className={`prod-filtro-btn ${mostrarFiltros || filtrosActivos ? 'activo' : ''}`}
                  onClick={() => {
                    setFiltrosDraft(filtros);
                    setMostrarFiltros(true);
                  }}
                  title="Filtros"
                >
                  <Icon name="settings" size={16} />
                  {filtrosActivos > 0 && <span className="prod-filtro-badge">{filtrosActivos}</span>}
                </button>
              </div>
              <button
                type="button"
                className="btn btn-success prod-add-btn"
                onClick={abrirAltaProducto}
                title="Nuevo producto"
                style={puedeGestionCatalogo ? undefined : { display: 'none' }}
                disabled={!puedeGestionCatalogo}
              >
                <Icon name="plus" size={20} />
              </button>
            </div>

            {mostrarFiltros && (
              <PortalFlotante>
              <div
                className="prod-modal-backdrop prod-filtros-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="prod-filtros-titulo"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setMostrarFiltros(false);
                }}
              >
                <div className="prod-filtros-modal">
                  <header className="prod-modal-header">
                    <h2 id="prod-filtros-titulo">Filtros de productos</h2>
                    <button
                      type="button"
                      className="prod-modal-close"
                      onClick={() => setMostrarFiltros(false)}
                      aria-label="Cerrar"
                    >
                      <Icon name="x" size={18} />
                    </button>
                  </header>
                  <div className="prod-filtros-modal-body">
                    <div className="prod-filtro-grupo">
                      <span className="muted">Tipo</span>
                      <div className="prod-chips">
                        {FILTROS_CHIP.tipo.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={filtrosDraft.tipo === c.id ? 'activo' : ''}
                            onClick={() => setFiltrosDraft({ ...filtrosDraft, tipo: c.id })}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="prod-filtro-grupo">
                      <span className="muted">Favoritos</span>
                      <div className="prod-chips">
                        {FILTROS_CHIP.favoritos.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={filtrosDraft.favoritos === c.id ? 'activo' : ''}
                            onClick={() => setFiltrosDraft({ ...filtrosDraft, favoritos: c.id })}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="prod-filtro-grupo">
                      <span className="muted">Existencia</span>
                      <div className="prod-chips">
                        {chipsExistencia.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={filtrosDraft.existencia === c.id ? 'activo' : ''}
                            onClick={() => setFiltrosDraft({ ...filtrosDraft, existencia: c.id })}
                          >
                            {c.label}
                            {c.id === 'negativa' && negativosCount > 0 ? ` (${negativosCount})` : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="prod-filtro-grupo">
                      <span className="muted">Disponible</span>
                      <div className="prod-chips">
                        {FILTROS_CHIP.disponible.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={filtrosDraft.disponible === c.id ? 'activo' : ''}
                            onClick={() => setFiltrosDraft({ ...filtrosDraft, disponible: c.id })}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="muted" style={{ display: 'block', marginTop: '0.35rem' }}>
                      Departamento
                      <select
                        className="select"
                        style={{ marginTop: '0.35rem' }}
                        value={filtrosDraft.departamento}
                        onChange={(e) => setFiltrosDraft({ ...filtrosDraft, departamento: e.target.value })}
                      >
                        <option value="">Todos</option>
                        {departamentos.map((d) => (
                          <option key={d} value={d}>
                            {etiquetaDepartamento(d)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="muted" style={{ display: 'block', marginTop: '0.65rem' }}>
                      Proveedor
                      <select
                        className="select"
                        style={{ marginTop: '0.35rem' }}
                        value={filtrosDraft.proveedor}
                        onChange={(e) => setFiltrosDraft({ ...filtrosDraft, proveedor: e.target.value })}
                      >
                        <option value="">Todos</option>
                        <option value="__ninguno__">Sin proveedor vinculado</option>
                        {proveedores.map((pr) => (
                          <option key={pr.id} value={String(pr.id)}>
                            {pr.nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="prod-filtros-modal-acciones">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ color: 'var(--brand-red)' }}
                      onClick={() => {
                        setFiltrosDraft(FILTROS_VACIOS);
                        setFiltros(FILTROS_VACIOS);
                      }}
                    >
                      Limpiar
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => setMostrarFiltros(false)}>
                      Cancelar
                    </button>
                    <button type="button" className="btn btn-primary" onClick={aplicarFiltros}>
                      Aplicar filtros
                    </button>
                  </div>
                </div>
              </div>
              </PortalFlotante>
            )}

            <div className="prod-lista-scroll">
              {rows.length === 0 ? (
                <p className="muted" style={{ padding: '1rem', textAlign: 'center' }}>
                  Sin productos. Usa + para dar de alta o el menú ⋮ para importar.
                </p>
              ) : (
                rows.map((p) => {
                  const activo = productoSeleccionado?.id === p.id;
                  const stockVista = etiquetaStockLista(p, sucursal, { verNegativos });
                  const stockNeg =
                    verNegativos &&
                    (Number(stockVista.primario) < 0 ||
                      (enCentral && stockVista.secundario != null && Number(stockVista.secundario) < 0));
                  const esFav = !enCentral && productoEsFavorito(p, sucursal);
                  return (
                    <div
                      key={p.id}
                      className={`prod-lista-item ${activo ? 'activo' : ''}${esFav ? ' es-favorito' : ''}${puedeFavoritosUi ? ' con-fav' : ''}`}
                    >
                      {puedeFavoritosUi ? (
                        <button
                          type="button"
                          className={`prod-lista-fav${esFav ? ' activo' : ''}`}
                          title={
                            esFav
                              ? (enMain ? 'Quitar favorito en todas las tiendas' : `Quitar de favoritos (${labelFavorito})`)
                              : (enMain ? 'Marcar favorito en todas las tiendas' : `Marcar favorito en ${labelFavorito}`)
                          }
                          aria-label={esFav ? 'Quitar favorito' : 'Marcar favorito'}
                          aria-pressed={esFav}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void toggleFavorito(p);
                          }}
                        >
                          <Icon name="star" size={20} strokeWidth={2.25} fill={esFav ? 'currentColor' : 'none'} />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="prod-lista-item-main"
                        onClick={() => seleccionarProducto(p)}
                      >
                        <ProductoThumb producto={p} size={48} className="prod-lista-thumb" sucursal={sucursal} verNegativos={verNegativos} />
                        <div className="prod-lista-meta">
                          <div className="prod-lista-codigo">{p.id}</div>
                          <div className="prod-lista-nombre">{p.nombre}</div>
                          <div
                            className="prod-lista-stock"
                            style={stockNeg ? { color: 'var(--brand-red)', fontWeight: 700 } : undefined}
                            title={
                              stockNeg
                                ? `Inventario teórico ${stockVista.primario}: se vendió sin existencias`
                                : undefined
                            }
                          >
                            {textoEtiquetaStock(p, sucursal, { verNegativos })}
                          </div>
                        </div>
                        <div className="prod-lista-precio">${Number(p.precio || 0).toFixed(2)}</div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          <section className="prod-detalle-panel card">
            <div className="prod-detalle-panel-head">
              <strong>Detalles del producto</strong>
              {productoSeleccionado && puedeGestionCatalogo && (
                <button type="button" className="btn btn-ghost" style={{ padding: '0.35rem' }} onClick={() => editar(productoSeleccionado)}>
                  <Icon name="settings" size={16} />
                </button>
              )}
            </div>
            <div className="prod-detalle-panel-body">
              <DetalleProducto
                producto={productoSeleccionado}
                supabase={supabase}
                sucursal={sucursal}
                proveedores={proveedores}
                vinculos={vinculos}
                verNegativos={verNegativos}
                onEditar={puedeGestionCatalogo ? editar : undefined}
                onToggleFavorito={puedeFavoritosUi ? toggleFavorito : undefined}
                onVincularProveedor={puedeGestionCatalogo ? vincularProveedor : undefined}
                onQuitarVinculo={puedeGestionCatalogo ? quitarVinculo : undefined}
                onFotoActualizada={puedeGestionCatalogo ? (row) => fusionarProducto?.(row) : undefined}
                onStockActualizado={fusionarProducto}
              />
            </div>
          </section>
        </div>
      )}

      <ModalAjusteInventario
        open={modalAjusteOpen && puedeAjustes}
        onClose={() => setModalAjusteOpen(false)}
        inventario={inventario}
        sucursal={sucursal}
        tiendaLabel={tiendaLabel}
        onElegir={abrirAjusteDesdeModal}
        onBorrarInventario={puedeVaciarInventario ? () => setVista('vaciarinventario') : undefined}
      />

      {(vista === 'alta' || vista === 'editar') && puedeGestionCatalogo && (
        <>
          <FormularioProducto
            form={form}
            setForm={setForm}
            departamentos={departamentos}
            esEdicion={esEdicionProducto}
            onDepartamentoAgregado={() => setTickDepartamentos((n) => n + 1)}
            onGuardar={guardar}
            onEliminar={puedeEliminarCatalogo ? () => eliminar(form.id) : undefined}
            onLimpiar={irLista}
            sucursal={sucursal}
            supabase={supabase}
            modoCatalogoCedis={filtroCatalogoCedis}
          />
          {form.id.trim() && vista === 'editar' && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-ghost" onClick={() => verHistorial(inventario.find((x) => x.id === form.id) || form)}>
                Ver historial (ventas y movimientos)
              </button>
            </div>
          )}
          {form.id.trim() && vista === 'editar' && (
            <div className="card">
              <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Proveedores de este producto</h4>
              <div className="grid-2" style={{ marginTop: '0.75rem' }}>
                <label className="muted">
                  Proveedor
                  <select className="select" style={{ marginTop: '0.35rem' }} value={nuevoProvId} onChange={(e) => setNuevoProvId(e.target.value)}>
                    <option value="">— Elegir —</option>
                    {proveedores.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="muted">
                  SKU proveedor (opcional)
                  <input className="input" style={{ marginTop: '0.35rem' }} value={nuevoSkuProv} onChange={(e) => setNuevoSkuProv(e.target.value)} />
                </label>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: '0.75rem' }}
                onClick={async () => {
                  if (!nuevoProvId) return alert('Elige proveedor.');
                  const { error } = await supabase.from('proveedor_producto').insert([
                    { proveedor_id: nuevoProvId, producto_id: form.id.trim(), sku_proveedor: nuevoSkuProv.trim() || null },
                  ]);
                  if (error) return alert(error.message);
                  setNuevoProvId('');
                  setNuevoSkuProv('');
                  loadVinculos(form.id);
                }}
              >
                Vincular proveedor
              </button>
              {vinculos.length > 0 && (
                <ul style={{ marginTop: '0.75rem' }}>
                  {vinculos.map((v) => (
                    <li key={v.id}>
                      {v.proveedores?.nombre || v.proveedor_id}
                      <button type="button" className="btn btn-danger" style={{ marginLeft: '0.5rem', padding: '0.2rem 0.4rem', fontSize: '0.75rem' }} onClick={async () => {
                        await supabase.from('proveedor_producto').delete().eq('id', v.id);
                        loadVinculos(form.id);
                      }}>
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      {vista === 'ajustes' && puedeAjustes && (
        <AjusteInventario
          key={`ajuste-${ajusteConfig.modo}-${ajusteConfig.tipo}-${ajusteConfig.departamento || ''}-${ajusteConfig.borrador?.id || ''}`}
          supabase={supabase}
          inventario={inventario}
          inventarioCompleto={inventarioCompleto || inventario}
          cargarDatos={cargarDatos}
          fusionarProducto={fusionarProducto}
          user={user}
          sucursal={sucursal}
          modoInicial={ajusteConfig.modo || 'libre'}
          tipoInicial={ajusteConfig.tipo || 'entrada'}
          departamentoInicial={ajusteConfig.departamento || null}
          borradorInicial={ajusteConfig.borrador || null}
          ocultarSelectorModo={
            Boolean(ajusteConfig.borrador) ||
            ajusteConfig.modo === 'departamento' ||
            ajusteConfig.modo === 'libre' ||
            ajusteConfig.modo === 'movimiento' ||
            ajusteConfig.modo === 'masivo'
          }
          onVolver={irLista}
        />
      )}

      {vista === 'traspaso' && (puedeTraspasos || permitirTraspasoDesdeRuta) && (
          <Traspasos
            supabase={supabase}
            inventario={inventario}
            inventarioCompleto={inventarioCompleto || inventario}
            cargarDatos={cargarDatos}
            fusionarProducto={fusionarProducto}
            user={user}
            sucursal={sucursal}
            onVolver={irLista}
            destinoInicial={destinoTraspasoLocal || undefined}
            lineasIniciales={lineasTraspasoLocal || undefined}
            notasIniciales={notasTraspasoLocal || undefined}
            traspasoIdInicial={traspasoIdLocal || undefined}
          />
        )}

      {vista === 'preinventario' && puedePreinventario && (
        <div className="card">
          <Preinventario
            supabase={supabase}
            inventario={inventario}
            user={user}
            sucursal={sucursal}
            onVolver={irLista}
          />
        </div>
      )}

      {vista === 'mover' && puedeGestionCatalogo && (
        <MoverProductosLote
          supabase={supabase}
          inventario={inventarioCompleto || inventario}
          proveedores={proveedores}
          productosPorProveedor={productosPorProveedor}
          idsConProveedor={idsConProveedor}
          onMapaProveedoresChange={cargarMapaProveedores}
          onCatalogoChange={cargarDatos}
        />
      )}

      {vista === 'etiquetas' && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Marca los productos o imprime todos los de la búsqueda actual ({rows.length}).
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={imprimirEtiquetas}>
              <Icon name="print" size={16} />
              Imprimir etiquetas
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setEtiquetasSel(new Set(rows.map((p) => p.id)))}>
              Seleccionar todos (filtro)
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setEtiquetasSel(new Set())}>
              Limpiar selección
            </button>
          </div>
          {tablaProductos({
            selectable: true,
            selected: etiquetasSel,
            onSelect: toggleEtiqueta,
            showActions: false,
          })}
        </div>
      )}

      {vista === 'importexport' && puedeGestionCatalogo && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            <strong>Paso 1:</strong> Elige archivo · <strong>Paso 2:</strong> Revisa proveedores · <strong>Paso 3:</strong> Confirma.
            Acepta la plantilla del POS o el Excel de <strong>SICAR</strong> (<code>Plantilla_Productos.xlsx</code>: el campo <em>departamento</em> se usa como proveedor/marca).
            Si el proveedor no existe, se crea solo. <strong>existencia</strong> → stock de la tienda activa.
          </p>
          {importAviso && (
            <p style={{ margin: '0 0 0.75rem', padding: '0.6rem 0.75rem', borderRadius: 8, background: 'rgba(59,105,181,0.1)', color: 'var(--brand-blue)', fontSize: '0.88rem' }}>
              {importAviso}
            </p>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <button type="button" className="btn btn-primary" onClick={descargarPlantillaExcel}>
              Plantilla Excel (.xlsx)
            </button>
            <button type="button" className="btn btn-ghost" onClick={descargarPlantillaCsv}>
              Plantilla CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={() => fileImportRef.current?.click()}>
              Importar Excel / CSV
            </button>
            <button type="button" className="btn btn-gold" onClick={() => exportarCatalogoCsv(inventario)}>
              Exportar catálogo CSV
            </button>
            <input
              ref={fileImportRef}
              type="file"
              accept=".xlsx,.xls,.xlsm,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              style={{ display: 'none' }}
              onChange={elegirArchivoImport}
            />
          </div>
          <details style={{ marginBottom: '1rem' }}>
            <summary className="muted" style={{ cursor: 'pointer' }}>Columnas de la plantilla</summary>
            <div className="table-wrap" style={{ marginTop: '0.5rem', maxHeight: '220px' }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Columna</th>
                    <th>Obligatoria</th>
                    <th>Descripción</th>
                  </tr>
                </thead>
                <tbody>
                  {COLUMNAS_CATALOGO.map((c) => (
                    <tr key={c.key}>
                      <td><code>{c.label}</code></td>
                      <td>{c.required ? 'Sí' : 'No'}</td>
                      <td className="muted" style={{ fontSize: '0.82rem' }}>{c.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <label className="muted" style={{ display: 'block' }}>
            Pegar desde Excel (copiar filas con encabezados)
            <textarea
              className="input"
              rows={4}
              style={{ marginTop: '0.35rem', width: '100%', fontFamily: 'monospace', fontSize: '0.8rem' }}
              value={textoPegado}
              onChange={(e) => setTextoPegado(e.target.value)}
              placeholder="codigo,nombre,precio_venta,stock_piso…"
            />
          </label>
          <button type="button" className="btn btn-ghost" style={{ marginTop: '0.5rem' }} onClick={pegarDesdePortapapeles} disabled={!textoPegado.trim()}>
            Previsualizar pegado
          </button>
          {importFilas.length === 0 && (
            <p className="muted" style={{ marginTop: '1rem', fontSize: '0.85rem' }}>
              Tras elegir el archivo verás la vista previa aquí. Si no aparece nada, revisa que la columna <code>codigo</code> y <code>nombre</code> tengan datos.
            </p>
          )}
          {importFilas.length > 0 && (
            <>
              <p className="muted" style={{ marginTop: '1rem' }}>
                Vista previa: <strong>{importNombre}</strong> · {importFilas.length} en archivo
                {proveedoresEnImport.length > 0 ? ` · ${importFilasFiltradas.length} con filtro actual` : ''}
              </p>

              {proveedoresEnImport.length > 0 && (
                <div className="card" style={{ marginBottom: '0.75rem', padding: '0.75rem', background: 'rgba(59,105,181,0.06)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <strong style={{ color: 'var(--brand-blue)', fontSize: '0.9rem' }}>
                      Migrar por proveedor ({proveedoresEnImport.length})
                    </strong>
                    <span style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }}
                        onClick={() => setImportProvSel(new Set(proveedoresEnImport.map((p) => p.nombre)))}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }}
                        onClick={() => setImportProvSel(new Set())}
                      >
                        Ninguno
                      </button>
                    </span>
                  </div>
                  <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.8rem' }}>
                    Marca solo los proveedores que quieres pasar al POS. Los que no existan se crean automáticamente.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: 180, overflowY: 'auto' }}>
                    {proveedoresEnImport.map((p) => {
                      const checked = importProvSel.has(p.nombre);
                      return (
                        <label key={p.nombre} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', cursor: 'pointer', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setImportProvSel((prev) => {
                                const next = new Set(prev);
                                if (next.has(p.nombre)) next.delete(p.nombre);
                                else next.add(p.nombre);
                                return next;
                              });
                            }}
                          />
                          <span style={{ flex: 1 }}>{p.nombre}</span>
                          <span className="muted">{p.count} prod.</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="table-wrap" style={{ maxHeight: '280px', marginBottom: '0.75rem' }}>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Nombre</th>
                      <th>Proveedor</th>
                      <th>Categoría</th>
                      <th>P. venta</th>
                      <th>Piso</th>
                      <th>En venta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importFilasFiltradas.slice(0, 50).map((f) => (
                      <tr key={`${f.id}-${f.proveedor || ''}`}>
                        <td>{f.id}</td>
                        <td>{f.nombre}</td>
                        <td>{f.proveedor || '—'}</td>
                        <td>{f.cat}</td>
                        <td>${Number(f.precio).toFixed(2)}</td>
                        <td>{f.stock_piso}</td>
                        <td>{f.en_venta ? 'Sí' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {importFilasFiltradas.length > 50 && (
                <p className="muted" style={{ fontSize: '0.82rem' }}>Mostrando 50 de {importFilasFiltradas.length} filas.</p>
              )}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-success" onClick={confirmarImport} disabled={importando || !importFilasFiltradas.length}>
                  {importando ? 'Importando…' : `Confirmar importación (${importFilasFiltradas.length})`}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setImportFilas([]);
                    setImportNombre('');
                    setTextoPegado('');
                    setImportProvSel(new Set());
                    setImportAviso('');
                  }}
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {vista === 'vaciarinventario' && puedeVaciarInventario && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-red)' }}>
          <p className="muted" style={{ marginTop: 0 }}>
            Pone en <strong>cero</strong> el inventario según el alcance elegido. Se registra en el historial de movimientos (Consultas → Consulta producto).
          </p>
          <p style={{ margin: '0 0 1rem', padding: '0.65rem 0.85rem', background: 'var(--surface-2, #f5f5f5)', borderRadius: 8, borderLeft: '4px solid var(--brand-red)' }}>
            Tienda que se vaciará:{' '}
            <strong style={{ color: 'var(--brand-red)' }}>{tiendaLabel}</strong>
            <span className="muted"> ({sucursal || 'MAIN'})</span>
            <span className="muted"> · {inventarioCompleto?.length || inventario.length} producto(s)</span>
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
            {opcionesVaciadoTienda.map((o) => (
              <label key={o.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="radio" name="alcanceVaciado" value={o.id} checked={alcanceVaciado === o.id} onChange={() => setAlcanceVaciado(o.id)} style={{ marginTop: '0.25rem' }} />
                <span>
                  <strong>{o.label}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>{o.desc}</span>
                </span>
              </label>
            ))}
          </div>
          <label className="muted" style={{ display: 'block' }}>
            Motivo (opcional)
            <input className="input" style={{ marginTop: '0.35rem' }} value={motivoVaciado} onChange={(e) => setMotivoVaciado(e.target.value)} placeholder="Conteo anual, cambio de sistema…" />
          </label>
          <button type="button" className="btn btn-danger" style={{ marginTop: '1rem' }} onClick={ejecutarVaciado} disabled={vaciando}>
            {vaciando
              ? 'Vaciando…'
              : alcanceVaciado === 'global'
                ? 'Vaciar inventario de TODAS las tiendas'
                : alcanceVaciado === 'cedis'
                  ? 'Vaciar CEDIS central ahora'
                  : `Vaciar inventario de ${tiendaLabel}`}
          </button>
        </div>
      )}

      {vista === 'historial' && productoHistorial && (
        <HistorialProducto
          supabase={supabase}
          producto={productoHistorial}
          sucursal={sucursal}
          verNegativos={verNegativos}
          onVolver={() => {
            setProductoHistorial(null);
            setVista('lista');
          }}
        />
      )}

      {vista === 'consolidar' && puedeConsolidar && (
        <ConsolidarVentasInventario
          supabase={supabase}
          inventario={inventario}
          inventarioCompleto={inventarioCompleto || inventario}
          sucursal={sucursal}
          user={user}
          cargarDatos={cargarDatos}
          onVolver={irLista}
          periodoInicial="hoy"
        />
      )}

      {vista === 'precios' && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0 }}>
            Elige un departamento y recorre los productos de uno en uno. El IVA y la compra sin impuestos son los del formulario. Cambiar el IVA ajusta el precio de caja; cambiar solo la compra no.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: '1 1 240px', minWidth: 0 }}>
              <Icon name="search" size={16} />
              <CampoCodigo
                inputRef={preciosBuscarRef}
                value={preciosQ}
                onChange={(e) => setPreciosQ(e.target.value)}
                onEscanear={(codigo) => {
                  const c = String(codigo || '').trim();
                  const exacto = productoPorCodigoExacto(inventario, c);
                  if (exacto) {
                    const depto = normalizarDepartamento(exacto.cat);
                    setPreciosDepto(departamentos.includes(depto) ? depto : '');
                    setPreciosProveedor('');
                    setPreciosQ('');
                    setPrecioFocoId(exacto.id);
                    enfocarProductoPrecios(exacto.id);
                    return;
                  }
                  setPreciosQ(c);
                  alert(`No se encontró el producto con código ${c} en el catálogo.`);
                }}
                beepAlEnter
                autoFocus
                placeholder="Buscar por nombre, código o escanear…"
                tituloCamara="Buscar producto para precio"
                inputStyle={{ flex: 1, minWidth: 0 }}
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: '1 1 220px', minWidth: 180 }}>
              <Icon name="package" size={16} />
              <span className="muted" style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>Departamento</span>
              <select
                className="select"
                style={{ flex: 1, minWidth: 140, fontWeight: 700 }}
                value={preciosDepto}
                onChange={(e) => {
                  setPreciosDepto(e.target.value);
                  setPrecioFocoId(null);
                }}
                title="Elige el departamento y recorre sus productos"
              >
                <option value="">Todos los departamentos</option>
                {departamentos.map((d) => (
                  <option key={d} value={d}>
                    {etiquetaDepartamento(d)}
                  </option>
                ))}
              </select>
            </label>
            <select
              className="select"
              style={{ flex: '0 1 180px', minWidth: 140 }}
              value={preciosProveedor}
              onChange={(e) => setPreciosProveedor(e.target.value)}
              title="Filtrar por proveedor"
            >
              <option value="">Todos los proveedores</option>
              <option value="__ninguno__">Sin proveedor</option>
              {proveedores.map((pr) => (
                <option key={pr.id} value={String(pr.id)}>
                  {pr.nombre || pr.id}
                </option>
              ))}
            </select>
            {preciosFiltrosActivos ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setPreciosQ('');
                  setPreciosDepto('');
                  setPreciosProveedor('');
                }}
              >
                Limpiar filtros
              </button>
            ) : null}
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {rowsPrecios.length} producto{rowsPrecios.length === 1 ? '' : 's'}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!rowsPrecios.length || rowsPrecios.findIndex((p) => String(p.id) === String(precioFocoId)) <= 0}
              onClick={() => irProductoPrecio(-1)}
            >
              ← Anterior
            </button>
            <strong style={{ fontSize: '0.92rem' }}>
              {rowsPrecios.length
                ? `${Math.max(1, rowsPrecios.findIndex((p) => String(p.id) === String(precioFocoId)) + 1)} de ${rowsPrecios.length}`
                : 'Sin productos'}
              {precioFocoId ? ` · ${rowsPrecios.find((p) => String(p.id) === String(precioFocoId))?.nombre || ''}` : ''}
            </strong>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!rowsPrecios.length || rowsPrecios.findIndex((p) => String(p.id) === String(precioFocoId)) >= rowsPrecios.length - 1}
              onClick={() => irProductoPrecio(1)}
            >
              Siguiente →
            </button>
          </div>
          <div className="table-wrap" style={{ maxHeight: '480px' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Producto</th>
                  <th>Impuesto (IVA)</th>
                  <th title="El mismo campo Sin impuestos del formulario">Compra sin impuestos</th>
                  <th>Con impuestos</th>
                  <th>Precio actual</th>
                  <th>Nuevo precio</th>
                </tr>
              </thead>
              <tbody>
                {rowsPrecios.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted" style={{ textAlign: 'center', padding: '1rem' }}>
                      Sin productos con los filtros actuales
                      {preciosQ.trim() ? ` («${preciosQ.trim()}»)` : ''}
                    </td>
                  </tr>
                ) : (
                  rowsPrecios.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setPrecioFocoId(p.id)}
                      style={String(p.id) === String(precioFocoId) ? { background: 'rgba(59, 102, 181, 0.12)' } : undefined}
                      ref={(el) => {
                        if (el) preciosFilaRefs.current.set(String(p.id), el);
                        else preciosFilaRefs.current.delete(String(p.id));
                      }}
                    >
                      <td>{p.id}</td>
                      <td>{p.nombre}</td>
                      <td>
                        <select
                          className="select"
                          aria-label={`IVA ${p.nombre || p.id}`}
                          style={{ minWidth: '7.5rem', padding: '0.35rem' }}
                          value={ivaDraft[p.id] ?? String(impuestoEfectivo(p.impuesto))}
                          onChange={(e) => {
                            setPrecioFocoId(p.id);
                            setIvaDraft({ ...ivaDraft, [p.id]: e.target.value });
                          }}
                        >
                          {OPCIONES_IMPUESTO.map((o) => (
                            <option key={o.value} value={String(o.value)}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min={0}
                          aria-label={`Compra sin impuestos ${p.nombre || p.id}`}
                          style={{ width: '7rem', padding: '0.35rem' }}
                          value={compraDraft[p.id] ?? ''}
                          onChange={(e) => {
                            setPrecioFocoId(p.id);
                            setCompraDraft({ ...compraDraft, [p.id]: e.target.value });
                          }}
                        />
                      </td>
                      <td>
                        ${conImpuesto(Number(compraDraft[p.id]) || 0, Number(ivaDraft[p.id] ?? impuestoEfectivo(p.impuesto))).toFixed(2)}
                      </td>
                      <td>${Number(p.precio).toFixed(2)}</td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min={0}
                          style={{ width: '7rem', padding: '0.35rem' }}
                          value={preciosDraft[p.id] ?? ''}
                          onChange={(e) => setPreciosDraft({ ...preciosDraft, [p.id]: e.target.value })}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-success" style={{ marginTop: '0.75rem' }} onClick={guardarPrecios} disabled={guardandoPrecios}>
            {guardandoPrecios ? 'Guardando…' : 'Guardar precios'}
          </button>
        </div>
      )}

      {vista === 'eliminar' && puedeEliminarCatalogo && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0, color: 'var(--brand-red)' }}>
            Marca productos para eliminarlos del catálogo. Esta acción no se puede deshacer.
          </p>
          <button type="button" className="btn btn-danger" style={{ marginBottom: '0.75rem' }} onClick={eliminarSeleccionados} disabled={!seleccionEliminar.size}>
            Eliminar seleccionados ({seleccionEliminar.size})
          </button>
          {tablaProductos({
            selectable: true,
            selected: seleccionEliminar,
            onSelect: toggleSelEliminar,
            showActions: false,
          })}
        </div>
      )}

      <VisorTutorialModal
        abierto={tutorialCedisAbierto}
        tutorial={TUTORIAL_CEDIS}
        onCerrar={() => setTutorialCedisAbierto(false)}
      />
    </div>
  );
}
