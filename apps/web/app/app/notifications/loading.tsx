import React from "react";

export default function NotificationsLoading(): React.JSX.Element {
  return (
    <div
      className="pl-route-skel space-y-4 max-w-[880px] mx-auto w-full"
      role="status"
      aria-busy="true"
      aria-label="Cargando notificaciones"
    >
      <span className="sr-only">Cargando notificaciones</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2 flex-1 min-w-[200px]">
          <div className="pl-skel-bar h-7 w-48 rounded-lg" />
          <div className="pl-skel-bar h-4 w-36 rounded" />
        </div>
        <div className="pl-skel-bar h-11 w-56 max-w-full rounded-xl" />
      </div>
      <div className="flex gap-2">
        <div className="pl-skel-bar h-11 w-24 rounded-xl" />
        <div className="pl-skel-bar h-11 w-36 rounded-xl" />
        <div className="pl-skel-bar h-11 w-28 rounded-xl" />
      </div>
      <div className="pl-skel-card rounded-2xl p-3 space-y-2">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div key={idx} className="flex items-start gap-3 p-2">
            <div className="pl-skel-bar h-9 w-9 rounded-full shrink-0" />
            <div className="flex-1 space-y-2 min-w-0">
              <div className="pl-skel-bar h-4 w-3/4 rounded" />
              <div className="pl-skel-bar h-3.5 w-full rounded" />
              <div className="pl-skel-bar h-3 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
