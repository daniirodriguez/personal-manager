import { useEffect, useState } from 'react';
import './App.css';

function App() {
  const [products, setProducts] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string[]>([]); // 👈 Ahora es un array vacío
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [newProduct, setNewProduct] = useState({
    name: '', sku: '', size: '', purchasePrice: '', additionalPrice: '', supplier: '', 
    category: '', isPaid: true, 
    purchaseDate: new Date().toISOString().split('T')[0],
    status: 'DISPONIBLE',
    sellPrice: '',
    sellPlatform: '',
    sellDate: new Date().toISOString().split('T')[0]
  });

  const fetchProducts = () => {
    fetch('[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products')
      .then((response) => response.json())
      .then((data) => setProducts(data))
      .catch((error) => console.error("Error al cargar los datos:", error));
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editingId ? `[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${editingId}` : '[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products';
      const method = editingId ? 'PATCH' : 'POST';

      const bodyData: any = {
        name: newProduct.name,
        sku: newProduct.sku,
        size: newProduct.size,
        purchasePrice: parseFloat(newProduct.purchasePrice),
        additionalPrice: newProduct.additionalPrice ? parseFloat(newProduct.additionalPrice) : 0,
        supplier: newProduct.supplier,
        category: newProduct.category,
        isPaid: newProduct.isPaid,
        purchaseDate: new Date(newProduct.purchaseDate).toISOString(),
        status: newProduct.status,
      };

      if (newProduct.status !== 'DISPONIBLE' && newProduct.status !== 'RESERVA') {
        bodyData.sellPrice = newProduct.sellPrice ? parseFloat(newProduct.sellPrice) : 0;
        bodyData.sellPlatform = newProduct.sellPlatform;
        bodyData.sellDate = new Date(newProduct.sellDate).toISOString();
      } else {
        bodyData.sellPrice = null;
        bodyData.sellPlatform = null;
        bodyData.sellDate = null;
      }

      if (!editingId) {
        bodyData.location = "CASA";
      }

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyData)
      });

      if (response.ok) {
        fetchProducts(); 
        cancelEdit(); 
      } else {
        const err = await response.json();
        alert("Error al guardar: " + JSON.stringify(err.message || err));
      }
    } catch (error) {
      console.error("Error de conexión:", error);
      alert("No se ha podido conectar con el servidor.");
    }
  };

  const handleEdit = (product: any) => {
    setNewProduct({
      name: product.name,
      sku: product.sku,
      size: product.size,
      purchasePrice: product.purchasePrice.toString(),
      additionalPrice: product.additionalPrice ? product.additionalPrice.toString() : '',
      supplier: product.supplier,
      category: product.category || '', 
      isPaid: product.isPaid !== undefined ? product.isPaid : true, 
      purchaseDate: product.purchaseDate ? new Date(product.purchaseDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      status: product.status || 'DISPONIBLE',
      sellPrice: product.sellPrice ? product.sellPrice.toString() : '',
      sellPlatform: product.sellPlatform || '',
      sellDate: product.sellDate ? new Date(product.sellDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
    });
    setEditingId(product.id);
    window.scrollTo(0, 0); 
  };

  const cancelEdit = () => {
    setNewProduct({ 
      name: '', sku: '', size: '', purchasePrice: '', additionalPrice: '', supplier: '', 
      category: '', isPaid: true,
      purchaseDate: new Date().toISOString().split('T')[0],
      status: 'DISPONIBLE', sellPrice: '', sellPlatform: '', sellDate: new Date().toISOString().split('T')[0]
    });
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("¿Seguro que quieres borrar este artículo definitivamente?")) return;
    try {
      const response = await fetch(`[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${id}`, { method: 'DELETE' });
      if (response.ok) fetchProducts();
    } catch (error) {
      console.error("Error al borrar:", error);
    }
  };

  const handleSell = async (id: string) => {
    const priceStr = window.prompt("1/3 - ¿Por cuánto se ha vendido finalmente?");
    if (!priceStr) return; 

    const platform = window.prompt("2/3 - ¿En qué plataforma o a quién? (ej. Vinted, Wallapop)");
    if (platform === null) return; 

    const dateStr = window.prompt("3/3 - ¿Qué día se vendió? (Formato AAAA-MM-DD)", new Date().toISOString().split('T')[0]);
    if (!dateStr) return; 

    try {
      const response = await fetch(`[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'ENVIO', 
          sellPrice: parseFloat(priceStr),
          sellPlatform: platform,
          sellDate: new Date(dateStr).toISOString()
        })
      });
      if (response.ok) {
        fetchProducts();
      } else {
        const err = await response.json();
        alert("Error del servidor al intentar vender: " + JSON.stringify(err.message || err));
      }
    } catch (error) {
      console.error("Error al marcar como vendido:", error);
    }
  };

  // 👇 NUEVA FUNCIÓN PARA EL BOTÓN ENVIADO 👇
  const handleEnviado = async (id: string) => {
    if (!window.confirm("¿Confirmas que ya has enviado el paquete y está en camino?")) return;
    try {
      const response = await fetch(`[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDIENTE' }) // Pasa a esperar el dinero
      });
      if (response.ok) {
        fetchProducts();
      } else {
        const err = await response.json();
        alert("Error al marcar como enviado: " + JSON.stringify(err.message || err));
      }
    } catch (error) {
      console.error("Error al enviar:", error);
    }
  };

  // 👇 Aquí está la función del botón que pedías 👇
  const handleCobrado = async (id: string) => {
    if (!window.confirm("¿Confirmas que el dinero ya ha entrado en tu cuenta?")) return;
    try {
      const response = await fetch(`[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'VENDIDO' })
      });
      if (response.ok) {
        fetchProducts();
      } else {
        const err = await response.json();
        alert("Error al marcar como cobrado: " + JSON.stringify(err.message || err));
      }
    } catch (error) {
      console.error("Error al cobrar:", error);
    }
  };

  const handleUndoSell = async (id: string) => {
    if (!window.confirm("¿Seguro que quieres deshacer esta venta y devolver el artículo al stock?")) return;
    try {
      const response = await fetch(`[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'DISPONIBLE',
          sellPrice: null,
          sellPlatform: null,
          sellDate: null
        })
      });
      if (response.ok) fetchProducts();
    } catch (error) {
      console.error("Error al deshacer venta:", error);
    }
  };

  const sortedProducts = [...products].sort((a, b) => {
    const timeA = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0;
    const timeB = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0;
    return timeA - timeB;
  });

  const filteredProducts = sortedProducts.filter((product) => {
    // 1. Filtro por texto
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch = 
      product.name.toLowerCase().includes(searchLower) ||
      product.sku.toLowerCase().includes(searchLower) ||
      product.supplier.toLowerCase().includes(searchLower) ||
      (product.category && product.category.toLowerCase().includes(searchLower));

    // 2. Filtro por estado (Múltiple)
    // Si el array está vacío (length === 0), mostramos todo. Si no, miramos si incluye el estado.
    const matchesStatus = statusFilter.length === 0 || statusFilter.includes(product.status);

    // 👇 3. NUEVO: Filtro por rango de fechas 👇
    let matchesDate = true;
    if (startDate || endDate) {
      // Nos quedamos solo con la parte "YYYY-MM-DD" para poder compararlo
      const prodDate = product.purchaseDate ? product.purchaseDate.split('T')[0] : '';
      if (startDate && prodDate < startDate) matchesDate = false;
      if (endDate && prodDate > endDate) matchesDate = false;
    }

    // Tiene que cumplir las tres condiciones para aparecer
    return matchesSearch && matchesStatus && matchesDate;
  });

  // Cálculos Dashboard (Actualizados a criterio de caja)
  const capitalInmovilizado = products
    .filter(p => (p.status === 'DISPONIBLE' || p.status === 'RESERVA') && p.isPaid)
    .reduce((total, p) => total + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0);

  const pagosPendientes = products
    .filter(p => (p.status === 'DISPONIBLE' || p.status === 'RESERVA') && !p.isPaid)
    .reduce((total, p) => total + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0);

  // 👇 NUEVO: Dinero esperado de ventas no cerradas (Pendiente y Envío)
  const cobrosPendientes = products
    .filter(p => (p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null)
    .reduce((total, p) => total + (parseFloat(p.sellPrice) || 0), 0);

  // 👇 ACTUALIZADO: Beneficio y ROI solo cuentan lo VENDIDO (dinero en mano)
  const beneficioNeto = products
    .filter(p => p.status === 'VENDIDO' && p.sellPrice != null)
    .reduce((total, p) => {
      const coste = (p.purchasePrice || 0) + (p.additionalPrice || 0);
      return total + ((parseFloat(p.sellPrice) || 0) - coste);
    }, 0);

  const costeTotalSalidas = products
    .filter(p => p.status === 'VENDIDO' && p.sellPrice != null)
    .reduce((total, p) => total + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0);
  
  const roiGlobal = costeTotalSalidas > 0 ? (beneficioNeto / costeTotalSalidas) * 100 : 0;

  const uniqueCategories = Array.from(new Set(products.map(p => p.category).filter(Boolean)));
  const showSellFields = newProduct.status !== 'DISPONIBLE' && newProduct.status !== 'RESERVA';

  return (
    <div style={{ padding: '20px', fontFamily: 'system-ui' }}>
      <h1>Inventario de drrsneakers</h1>
      
      {/* 👇 Tarjetas del Dashboard (Ahora son 5) 👇 */}
        <div style={{ display: 'flex', gap: '15px', marginBottom: '20px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '150px', backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #007bff' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#555', fontSize: '14px' }}>Capital en Stock</h3>
          <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold' }}>{capitalInmovilizado.toFixed(2)} €</p>
        </div>
        
        <div style={{ flex: 1, minWidth: '150px', backgroundColor: '#fff8f1', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #fd7e14' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#555', fontSize: '14px' }}>Pagos Pendientes</h3>
          <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#fd7e14' }}>{pagosPendientes.toFixed(2)} €</p>
        </div>

        {/* NUEVA TARJETA: COBROS PENDIENTES */}
        <div style={{ flex: 1, minWidth: '150px', backgroundColor: '#fffce8', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #ffc107' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#555', fontSize: '14px' }}>Cobros Pendientes</h3>
          <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#d39e00' }}>{cobrosPendientes.toFixed(2)} €</p>
        </div>
        
        <div style={{ flex: 1, minWidth: '150px', backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #28a745' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#555', fontSize: '14px' }}>Beneficio Histórico</h3>
          <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: beneficioNeto >= 0 ? '#28a745' : '#dc3545' }}>
            {beneficioNeto > 0 ? '+' : ''}{beneficioNeto.toFixed(2)} €
          </p>
        </div>

        <div style={{ flex: 1, minWidth: '150px', backgroundColor: '#f0f9ff', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #17a2b8' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#555', fontSize: '14px' }}>ROI Medio</h3>
          <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: roiGlobal >= 0 ? '#17a2b8' : '#dc3545' }}>
            {roiGlobal > 0 ? '+' : ''}{roiGlobal.toFixed(2)} %
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ marginBottom: '20px', padding: '15px', border: editingId ? '2px solid #ffc107' : '1px solid #ccc', borderRadius: '8px', display: 'flex', gap: '10px', flexWrap: 'wrap', backgroundColor: editingId ? '#fffdf5' : 'white', alignItems: 'center' }}>
        {editingId && <div style={{ width: '100%', fontWeight: 'bold', color: '#856404', marginBottom: '5px' }}>✏️ Editando artículo...</div>}
        
        <input type="text" placeholder="Zapatilla / Artículo" value={newProduct.name} onChange={e => setNewProduct({...newProduct, name: e.target.value})} required />
        <input 
          list="category-options"
          placeholder="Categoría (elige o escribe)" 
          value={newProduct.category} 
          onChange={e => setNewProduct({...newProduct, category: e.target.value})} 
          required 
          style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }} 
        />
        <datalist id="category-options">
          {uniqueCategories.map(cat => (
            <option key={cat as string} value={cat as string} />
          ))}
        </datalist>
        <input type="text" placeholder="SKU" value={newProduct.sku} onChange={e => setNewProduct({...newProduct, sku: e.target.value})} required />
        <input type="text" placeholder="Talla (ej. 43 o OS)" value={newProduct.size} onChange={e => setNewProduct({...newProduct, size: e.target.value})} required />
        <input type="date" value={newProduct.purchaseDate} onChange={e => setNewProduct({...newProduct, purchaseDate: e.target.value})} required style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }} />
        <input type="number" step="0.01" placeholder="Precio Compra" value={newProduct.purchasePrice} onChange={e => setNewProduct({...newProduct, purchasePrice: e.target.value})} required />
        <input type="number" step="0.01" placeholder="Gastos extra (€)" value={newProduct.additionalPrice} onChange={e => setNewProduct({...newProduct, additionalPrice: e.target.value})} style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }} />
        <input type="text" placeholder="Proveedor" value={newProduct.supplier} onChange={e => setNewProduct({...newProduct, supplier: e.target.value})} required />
        
        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px', backgroundColor: '#e9ecef', borderRadius: '4px', cursor: 'pointer' }}>
          <input type="checkbox" checked={newProduct.isPaid} onChange={e => setNewProduct({...newProduct, isPaid: e.target.checked})} style={{ width: '16px', height: '16px' }} />
          Pagado
        </label>

        <select 
          value={newProduct.status} 
          onChange={e => setNewProduct({...newProduct, status: e.target.value})} 
          style={{ padding: '8px', borderRadius: '4px', border: '2px solid #007bff', fontWeight: 'bold' }}
        >
          <option value="DISPONIBLE">DISPONIBLE</option>
          <option value="RESERVA">RESERVA</option>
        </select>

        {showSellFields && (
          <div style={{ display: 'flex', gap: '10px', padding: '8px', backgroundColor: '#f8f9fa', borderRadius: '4px', border: '1px dashed #ccc' }}>
            <input type="number" step="0.01" placeholder="Precio Venta" value={newProduct.sellPrice} onChange={e => setNewProduct({...newProduct, sellPrice: e.target.value})} required={showSellFields} />
            <input type="text" placeholder="Plataforma / Cliente" value={newProduct.sellPlatform} onChange={e => setNewProduct({...newProduct, sellPlatform: e.target.value})} required={showSellFields} />
            <input type="date" value={newProduct.sellDate} onChange={e => setNewProduct({...newProduct, sellDate: e.target.value})} required={showSellFields} />
          </div>
        )}
        
        <button type="submit" style={{ padding: '5px 15px', backgroundColor: editingId ? '#ffc107' : '#007bff', color: editingId ? 'black' : 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>
          {editingId ? 'Guardar Cambios' : 'Añadir al Stock'}
        </button>
        {editingId && (
          <button type="button" onClick={cancelEdit} style={{ padding: '5px 15px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
            Cancelar
          </button>
        )}
      </form>

      {/* BARRA DE BÚSQUEDA Y FILTROS */}
      <div style={{ display: 'flex', gap: '15px', marginBottom: '15px', alignItems: 'center', flexWrap: 'wrap' }}>
        
        <input 
          type="text" 
          placeholder="🔍 Buscar artículo, SKU..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ padding: '10px', flex: 1, minWidth: '200px', borderRadius: '4px', border: '1px solid #000' }}
        />
        
        {/* 👇 NUEVO: Bloque de fechas 👇 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>📅 Desde:</span>
          <input 
            type="date" 
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ padding: '8px', borderRadius: '4px', border: '1px solid #000' }}
          />
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>Hasta:</span>
          <input 
            type="date" 
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={{ padding: '8px', borderRadius: '4px', border: '1px solid #000' }}
          />
        </div>

        {/* 👇 NUEVO: Filtros de estado por casillas múltiples 👇 */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', backgroundColor: '#f8f9fa', padding: '8px 12px', borderRadius: '4px', border: '1px solid #ccc' }}>
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>Mostrar:</span>
          {['DISPONIBLE', 'RESERVA', 'ENVIO', 'PENDIENTE', 'VENDIDO'].map(estado => {
            const iconos: any = { DISPONIBLE: '⚪', RESERVA: '🟣', ENVIO: '🟠', PENDIENTE: '🟡', VENDIDO: '🟢' };
            return (
              <label key={estado} style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '13px', fontWeight: '500' }}>
                <input 
                  type="checkbox" 
                  checked={statusFilter.includes(estado)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      // Si marcamos, añadimos el estado a la lista
                      setStatusFilter([...statusFilter, estado]);
                    } else {
                      // Si desmarcamos, lo sacamos de la lista
                      setStatusFilter(statusFilter.filter(s => s !== estado));
                    }
                  }}
                />
                {iconos[estado]} {estado}
              </label>
            );
          })}
        </div>
        
      </div>

      {products.length === 0 ? (
        <p>Inventario vacío o cargando...</p>
      ) : (
        <table border={1} style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '10px' }}>
          <thead>
            <tr style={{ backgroundColor: '#333', color: 'white' }}>
              <th style={{ padding: '10px' }}>Artículo</th>
              <th style={{ padding: '10px' }}>Categoría</th>
              <th style={{ padding: '10px' }}>SKU</th>
              <th style={{ padding: '10px' }}>Talla</th>
              <th style={{ padding: '10px' }}>Estado</th>
              <th style={{ padding: '10px' }}>Pagado</th>
              <th style={{ padding: '10px' }}>Coste Total</th>
              <th style={{ padding: '10px' }}>Venta</th>
              <th style={{ padding: '10px' }}>Beneficio</th>
              <th style={{ padding: '10px' }}>ROI</th>
              <th style={{ padding: '10px' }}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filteredProducts.map((product) => {
              const costeTotal = product.purchasePrice + (product.additionalPrice || 0);
              const hasBeenSold = product.status !== 'DISPONIBLE' && product.status !== 'RESERVA' && product.sellPrice != null; 
              
              const beneficioNum = hasBeenSold ? (product.sellPrice - costeTotal) : 0;
              const beneficio = hasBeenSold ? beneficioNum.toFixed(2) : '-';
              const roi = hasBeenSold && costeTotal > 0 ? ((beneficioNum / costeTotal) * 100).toFixed(2) : '-';

              let rowColor = 'white';
              if (product.status === 'VENDIDO') rowColor = '#e8f5e9';
              if (product.status === 'PENDIENTE') rowColor = '#fff3cd'; 
              if (product.status === 'ENVIO') rowColor = '#ffeeba';
              if (product.status === 'RESERVA') rowColor = '#f3e5f5';

              return (
                <tr key={product.id} style={{ backgroundColor: rowColor, color: 'black' }}>
                  <td style={{ padding: '10px' }}>{product.name}</td>
                  <td style={{ padding: '10px', fontWeight: '500' }}>{product.category}</td>
                  <td style={{ padding: '10px' }}>{product.sku}</td>
                  <td style={{ padding: '10px' }}>{product.size}</td>
                  <td style={{ padding: '10px', fontWeight: 'bold' }}>{product.status}</td>
                  <td style={{ padding: '10px', textAlign: 'center' }}>
                    {product.isPaid ? '✅' : '⏳'}
                  </td>
                  <td style={{ padding: '10px' }}>{costeTotal.toFixed(2)} €</td>
                  <td style={{ padding: '10px' }}>
                    {hasBeenSold ? (
                      <>
                        <div>{product.sellPrice} €</div>
                        {product.sellPlatform && <div style={{ fontSize: '12px', color: '#28a745', fontWeight: 'bold' }}>{product.sellPlatform}</div>}
                        {product.sellDate && <div style={{ fontSize: '11px', color: '#666' }}>{new Date(product.sellDate).toLocaleDateString()}</div>}
                      </>
                    ) : '-'}
                  </td>
                  <td style={{ padding: '10px', color: hasBeenSold && parseFloat(beneficio) > 0 ? '#28a745' : 'inherit', fontWeight: 'bold' }}>
                    {hasBeenSold ? `${parseFloat(beneficio) > 0 ? '+' : ''}${beneficio} €` : '-'}
                  </td>
                  <td style={{ padding: '10px', color: hasBeenSold && parseFloat(roi) > 0 ? '#17a2b8' : 'inherit', fontWeight: 'bold' }}>
                    {hasBeenSold ? `${parseFloat(roi) > 0 ? '+' : ''}${roi} %` : '-'}
                  </td>
                  <td style={{ padding: '10px', display: 'flex', gap: '5px' }}>
                    
                    {/* BOTÓN VENDER */}
                    {(product.status === 'DISPONIBLE' || product.status === 'RESERVA') && (
                      <button onClick={() => handleSell(product.id)} style={{ backgroundColor: '#28a745', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>VENDER</button>
                    )}

                    {/* 👇 NUEVO BOTÓN: ENVIADO 👇 */}
                    {product.status === 'ENVIO' && (
                      <button onClick={() => handleEnviado(product.id)} style={{ backgroundColor: '#fd7e14', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>ENVIADO</button>
                    )}
                    
                    {/* 👇 EL BOTÓN COBRADO 👇 */}
                    {product.status === 'PENDIENTE' && (
                      <button onClick={() => handleCobrado(product.id)} style={{ backgroundColor: '#17a2b8', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>COBRADO</button>
                    )}

                    {/* BOTÓN DESHACER */}
                    {(product.status === 'VENDIDO' || product.status === 'PENDIENTE' || product.status === 'ENVIO') && (
                      <button onClick={() => handleUndoSell(product.id)} style={{ backgroundColor: '#6c757d', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>Deshacer</button>
                    )}
                    
                    <button onClick={() => handleEdit(product)} style={{ backgroundColor: '#ffc107', color: 'black', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>Editar</button>
                    <button onClick={() => handleDelete(product.id)} style={{ backgroundColor: '#dc3545', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>Borrar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default App;