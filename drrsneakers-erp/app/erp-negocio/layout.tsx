import { BusinessTabs } from "@/components/business-tabs"

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BusinessTabs />
      {/* Al cambiar de pestaña solo se anima esto; las pestañas se quedan quietas. */}
      <div data-route-content>{children}</div>
    </>
  )
}
