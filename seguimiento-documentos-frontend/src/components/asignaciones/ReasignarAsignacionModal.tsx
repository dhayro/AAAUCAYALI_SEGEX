import { useEffect, useState } from "react";
import { toast } from "sonner";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import SearchableSelect from "@/components/form/SearchableSelect";
import api from "@/utils/api";
import { CloseIcon } from "@/icons";

type Props = {
  asignacion: { id: number; cut: string };
  onClose: () => void;
  onDone: () => void;
};

type UsuarioOpcion = { id: number; nombre: string; apellido?: string; cargo?: string | null };

export default function ReasignarAsignacionModal({ asignacion, onClose, onDone }: Props) {
  const [usuarios, setUsuarios] = useState<UsuarioOpcion[]>([]);
  const [idUsuario, setIdUsuario] = useState<number | "">("");
  const [dias, setDias] = useState("");
  const [observacion, setObservacion] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    buscarUsuarios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buscarUsuarios = async (termino = "") => {
    try {
      const params: any = {};
      if (termino) params.filtro = termino;
      const res = await api.get("/usuarios/select", { params });
      setUsuarios(Array.isArray(res.data) ? res.data : []);
    } catch {
      setUsuarios([]);
    }
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (idUsuario === "") return toast.error("Elija el usuario al que se reasigna");
    if (!Number(dias) || Number(dias) < 1) return toast.error("Indique los días de plazo del nuevo usuario");

    setEnviando(true);
    try {
      await api.post(`/asignaciones-expediente/${asignacion.id}/reasignar`, {
        id_usuario: idUsuario,
        plazo_atencion: Number(dias),
        observacion,
      });
      toast.success("Expediente reasignado: el nuevo usuario tiene su plazo desde hoy");
      onDone();
    } catch (error: any) {
      toast.error(error.response?.data?.mensaje || "Error al reasignar el expediente");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={enviar} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-2xl dark:bg-gray-800">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Reasignar expediente</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:text-gray-400">
            <CloseIcon className="h-6 w-6" />
          </button>
        </div>

        <p className="text-sm text-gray-600 dark:text-gray-400">
          CUT <strong>{asignacion.cut}</strong>. La respuesta que tenga hasta hoy queda en su historial, y el nuevo usuario empieza con
          una respuesta nueva.
        </p>

        <div>
          <Label>Nuevo usuario *</Label>
          <SearchableSelect
            value={idUsuario}
            onChange={(valor) => setIdUsuario(valor === "" ? "" : Number(valor))}
            options={usuarios.map((u) => ({ id: u.id, nombre: u.cargo ? `${u.nombre} (${u.cargo})` : u.nombre }))}
            onSearch={(termino) => buscarUsuarios(termino)}
            placeholder="Buscar usuario..."
          />
        </div>

        <div>
          <Label>Días de plazo para el nuevo usuario *</Label>
          <Input type="number" min={1} value={dias} onChange={(e) => setDias(e.target.value)} placeholder="Ej: 5" />
        </div>

        <div>
          <Label>Observación (opcional)</Label>
          <textarea
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            rows={3}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-700"
          />
        </div>

        <div className="flex gap-3 border-t pt-4 dark:border-gray-700">
          <button
            type="submit"
            disabled={enviando}
            className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {enviando ? "Reasignando..." : "Reasignar"}
          </button>
          <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 dark:border-gray-600 dark:text-gray-300">
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
