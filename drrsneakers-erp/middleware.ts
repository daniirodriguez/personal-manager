import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(req: NextRequest) {
  // Obtenemos la cabecera de autenticación del navegador
  const basicAuth = req.headers.get('authorization')

  if (basicAuth) {
    const authValue = basicAuth.split(' ')[1]
    const [user, pwd] = atob(authValue).split(':')

    // Aquí comprobamos que el usuario sea "dani" y la contraseña la que configuremos en Vercel
    if (user === 'dani' && pwd === process.env.ERP_PASSWORD) {
      return NextResponse.next()
    }
  }

  // Si no hay contraseña o es incorrecta, bloqueamos la pantalla
  return new NextResponse('Acceso denegado: Introduce tus credenciales.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="ERP drrsneakers"',
    },
  })
}

// Esto indica que el candado se aplica a todas las páginas de tu web
export const config = {
  matcher: '/:path*',
}