import { logoUrl, type Company } from "@/api/jobs"

const tones = ["bg-[#b3eddd]", "bg-[#c7c6ff]", "bg-[#ffcd9c]", "bg-[#b9daf8]", "bg-[#e7f7ac]"]

export function CompanyMark({ company }: { company: Company }) {
  const initials = company.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("")
  const tone = tones[(company.name.charCodeAt(0) + company.name.length) % tones.length]
  return company.logo_url ? (
    <img src={logoUrl(company.logo_url)} alt="" className="size-12 shrink-0 rounded-xl bg-white object-contain" />
  ) : (
    <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-xl text-lg font-bold uppercase tracking-tight text-slate-950 ${tone}`}>
      {initials}
    </span>
  )
}
