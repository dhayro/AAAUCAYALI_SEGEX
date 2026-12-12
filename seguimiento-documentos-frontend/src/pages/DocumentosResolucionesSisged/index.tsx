import DocumentosCreadosSisged from "@/pages/DocumentosCreadosSisged";

// Resoluciones directoriales y actas de notificación de la AAA Ucayali (solo lectura).
export default function DocumentosResolucionesSisged() {
  return (
    <DocumentosCreadosSisged
      fijo={{
        titulo: "Resoluciones y actas de notificación",
        descripcion: "Resoluciones directoriales y actas de notificación de la AAA Ucayali, por rango de fechas.",
        tipos: ["RESOLUCION DIRECTORAL", "ACTA DE NOTIFICACION"],
      }}
    />
  );
}
