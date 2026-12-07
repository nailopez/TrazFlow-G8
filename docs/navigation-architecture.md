# Navegación sobre FRONT

Base: `origin/FRONT`, commit `32e183f`. Criterios de UI/UX Pro Max: jerarquía visible, enlaces profundos, ubicación activa, regreso predecible y controles accesibles. Se conserva el sistema visual de FRONT: colores cálidos, Archivo/Geist, iconos Lucide y tokens de superficies, bordes y movimiento.

## Diagnóstico

El menú de logística tenía 12 destinos al mismo nivel y dos entradas distintas para la cuenta. Mezclaba etapas de despacho, distintas vistas de mercadería, riesgos y administración. La longitud obligaba a recorrer el drawer y no explicaba qué pantallas pertenecen a la misma tarea.

## Agrupación

| Área | Vistas internas | Criterio |
| --- | --- | --- |
| Inicio | Centro de control | Resumen y accesos contextuales a la operación. |
| Despachos | Órdenes, próximos pedidos, planificación de viajes | Preparar, anticipar y organizar la salida de mercadería. |
| Inventario | Stock, pallets, lotes, ubicaciones | Consultar qué hay, cómo está identificado y dónde se encuentra. |
| Alertas | Stock y vencimientos, mercadería inmovilizada | Detectar excepciones y decidir acciones correctivas. |
| Empresa | Operadores, integración ERP | Administrar el equipo y la conexión de datos de la empresa. |
| Mi cuenta | Plan y pagos, seguridad personal | Un acceso estable a la cuenta; cada opción conserva sus permisos. |

Cinco entradas principales y una tarjeta de cuenta. Los subtítulos del drawer explican qué contiene cada área. La navegación entre pantallas aparece sobre el contenido, con un tratamiento distinto de las pestañas y filtros internos ya existentes. En móvil se distribuye en varias líneas, sin esconder opciones fuera de pantalla.

## Decisiones de alcance

- **Stock y Pallets permanecen separados dentro de Inventario:** Stock muestra existencias actuales por depósito; Pallets permite consultar estados e historial operativo. Unir sus tablas cambiaría el significado de sus filtros.
- **Pallets y Lotes pertenecen a Inventario:** son dos formas de encontrar la mercadería y acceder a su trazabilidad. “Seguimiento” sería ambiguo junto a viajes, entregas y alertas.
- **Conteos, importación y administración de depósitos son tareas contextuales:** se conservan sus accesos desde Stock/Ubicaciones y sus enlaces de regreso. El conteo de logística mantiene activa la vista de origen. Pasar entre Stock y Ubicaciones conserva `deposito`, sin trasladar filtros incompatibles.
- **Alertas sigue visible en el primer nivel:** la reducción del menú no debe esconder vencimientos, faltantes o mercadería sin movimiento dentro de administración.
- **No se añaden acordeones al drawer:** las cinco áreas son visibles y seleccionables sin expandir grupos; solo se muestran las opciones del área de trabajo actual.
- **Las cabeceras priorizan acciones:** los enlaces genéricos “Ver stock” y “Ver ubicaciones” se sustituyen por la navegación interna compartida; se mantienen los accesos contextuales dentro del detalle de cada depósito y las acciones de importar o administrar.
- **Mi cuenta no concede permisos nuevos:** logística mantiene plan/pagos y seguridad; depósito y chofer acceden únicamente a su seguridad.
- **Depósito conserva una navegación operativa breve:** Confirmar despacho e Inventario (ubicaciones, armar pallet, conteo). Inventario abre Ubicaciones, una consulta, antes de pedirle al usuario que complete un formulario. Chofer conserva Mis entregas. No se trasladan secciones de logística a otros roles.
- **Las URLs y los procesos de negocio se conservan:** los enlaces guardados, detalles, revisión del plan, filtros, formularios y permisos del servidor siguen funcionando.

## Verificación

Pruebas de clasificación de rutas y roles, conteos desde Stock/Ubicaciones, trazabilidad de lotes/pallets y destinos del menú anterior. Pruebas de navegador para móvil, tablet y escritorio: navegación local, atrás del navegador, cuenta/seguridad, alcance por depósito, drawer horizontal, Escape y roles operativos. Revisión visual con capturas del entorno de fixtures; no sustituye la validación de datos reales del ERP.
