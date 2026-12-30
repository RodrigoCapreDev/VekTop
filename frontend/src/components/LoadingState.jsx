import React from "react"

function Rows({ calendar }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-100">
      <div className={calendar ? "h-16 bg-slate-50" : "h-10 bg-slate-50"}/>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-t border-slate-100 px-4">
          {calendar ? (
            <>
              <div className="h-2 w-10 rounded bg-slate-100"/>
              {[1, 2, 3].map(column => (
                <div key={column} className="h-16 flex-1 border-l border-slate-100"/>
              ))}
            </>
          ) : (
            <div className="grid h-16 w-full grid-cols-2 items-center gap-6 sm:grid-cols-4">
              <div className="h-3 w-3/4 rounded bg-slate-100"/>
              <div className="h-3 w-1/2 rounded bg-slate-100"/>
              <div className="hidden h-3 w-2/3 rounded bg-slate-100 sm:block"/>
              <div className="hidden h-3 w-1/3 rounded bg-slate-100 sm:block"/>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export default function LoadingState({ layout, children }) {
  const calendar = layout === "calendar"
  return (
    <div role="status">
      <span className="sr-only">{children}</span>
      <div aria-hidden="true" className="page-skeleton">
        <div className="flex h-10 items-center justify-between gap-4">
          <div className="h-6 w-40 rounded-md bg-slate-100"/>
          <div className="h-9 w-28 rounded-md bg-slate-100"/>
        </div>
        {layout === "detail" ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i}>
                <div className="mb-2 h-3 w-24 rounded bg-slate-100"/>
                <div className="h-10 rounded-lg bg-slate-50"/>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="my-4 flex items-center gap-3">
              <div className="h-10 w-full max-w-md rounded-lg bg-slate-100"/>
              {calendar && <div className="ml-auto hidden h-10 w-48 rounded-lg bg-slate-100 sm:block"/>}
            </div>
            {layout === "schedule" && <div className="mb-4 h-10 rounded-lg bg-slate-50"/>}
            {(calendar || layout === "billing") && (
              <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className={calendar ? "h-12 rounded-lg bg-slate-50" : "h-24 rounded-lg bg-slate-50"}/>
                ))}
              </div>
            )}
            <Rows calendar={calendar}/>
          </>
        )}
      </div>
    </div>
  )
}
