import ReporteTabla, { type Columna } from "@/components/reportes/ReporteTabla";

const columnas: Columna[] = [
  { titulo: "Usuario", celda: (f) => <span className="font-medium">{f.usuario}</span>, excel: (f) => f.usuario },
  { titulo: "Nombre", celda: (f) => f.nombre, excel: (f) => f.nombre },
  {
    titulo: "Usuarios SISGED del periodo",
    celda: (f) =>
      f.usuarios_sisged_periodo ? (
        <span className="block max-w-md whitespace-normal break-words text-sm">
          {f.usuarios_sisged_periodo.split(" | ").map((vigencia: string, i: number) => {
            const corte = vigencia.indexOf(" (");
            const codigo = corte >= 0 ? vigencia.slice(0, corte) : vigencia;
            const detalle = corte >= 0 ? vigencia.slice(corte) : "";
            return (
              <span key={i}>
                {i > 0 && " | "}
                <span className="font-semibold">{codigo}</span>
                {detalle}
              </span>
            );
          })}
        </span>
      ) : (
        "—"
      ),
    excel: (f) => f.usuarios_sisged_periodo,
  },
  { titulo: "Cantidad", align: "center", celda: (f) => f.cantidad_periodo, excel: (f) => f.cantidad_periodo },
  {
    titulo: "Usuario SISGED actual",
    celda: (f) => <span className="font-semibold text-brand-700 dark:text-brand-300">{f.usuario_sisged_actual}</span>,
    excel: (f) => f.usuario_sisged_actual,
  },
  { titulo: "Vigencia actual", celda: (f) => f.vigencia_actual, excel: (f) => f.vigencia_actual },
];

export default function ReporteUsuariosSisged() {
  return (
    <ReporteTabla
      titulo="Usuarios de SISGED por periodo"
      descripcion="Usuarios de SISGED que correspondieron a cada usuario en el periodo, y su usuario SISGED actual"
      endpoint="/reportes/usuarios-sisged"
      nombreArchivo="Reporte-Usuarios-SISGED"
      columnas={columnas}
      anchoMinimo={1300}
      indicadores={[{ titulo: "Usuarios con SISGED", clave: "total", tono: "text-brand-600 dark:text-brand-400" }]}
    />
  );
}
