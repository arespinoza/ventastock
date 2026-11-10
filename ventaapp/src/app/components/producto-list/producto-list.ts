import { ChangeDetectorRef, Component, HostListener } from '@angular/core';
import { ProductoApi } from '../../services/producto-api';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { SupabaseStorageService } from '../../services/supabase-storage';
import { ToastService } from '../../services/toast';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-producto-list',
  imports: [CommonModule, FormsModule],
  templateUrl: './producto-list.html',
  styleUrl: './producto-list.css',
})
export class ProductoList {
  productos: Array<any> = [];
  nombreFiltro = '';
  soloSinStock = false;
  fotoAmpliada: string | null = null;
  eliminandoFotoIds = new Set<number>();
  private solicitudProductos = 0;

  constructor(private productoApi: ProductoApi,
              private router: Router,
              private cd: ChangeDetectorRef,
              private supabaseStorage: SupabaseStorageService,
              private toast: ToastService) { }

  getProductos(nombre = this.nombreFiltro) {
    const solicitudActual = ++this.solicitudProductos;

    this.productoApi.getProductos(nombre).subscribe((data) => {
      if (solicitudActual !== this.solicitudProductos) {
        return;
      }

      this.productos = this.soloSinStock
        ? data.filter((producto: any) =>
          producto.stock !== null
          && producto.stock !== undefined
          && Number(producto.stock) === 0)
        : data;
      this.cd.detectChanges();
    });
  }

  filtrarProductos() {
    this.getProductos();
  }

  limpiarFiltrosYMostrarTodos() {
    this.nombreFiltro = '';
    this.soloSinStock = false;
    this.getProductos();
  }

  mostrarProductosSinStock() {
    this.soloSinStock = true;
    this.getProductos();
  }

  obtenerMiniatura(foto: string): string {
    /**
    const marcadorObjetoPublico = '/storage/v1/object/public/';

    if (!foto.includes(marcadorObjetoPublico)) {
      return foto;
    }

    return foto
      .replace(marcadorObjetoPublico, '/storage/v1/render/image/public/')
      + '?width=96&height=96&resize=cover&quality=65';
    **/
   return foto;
  }

  ampliarFoto(foto: string) {
    this.fotoAmpliada = foto;
  }

  cerrarFoto() {
    this.fotoAmpliada = null;
  }

  @HostListener('document:keydown.escape')
  cerrarFotoConEscape() {
    this.cerrarFoto();
  }


  navigateTo(path: string) {
    console.log('Navegando a:', path);
    this.router.navigate([path]);
  }

  deleteProducto(producto: any) {
    if (confirm('¿Estás seguro de eliminar este producto?')) {
      this.productoApi.deleteProducto(producto.id).subscribe(() => {
        this.getProductos();
        this.cd.detectChanges();
      });
    }
  }

  async eliminarFotoProducto(producto: any) {
    if (!producto.foto || this.eliminandoFotoIds.has(producto.id)) {
      return;
    }

    if (!confirm(`¿Estás seguro de eliminar la foto de "${producto.nombre}"?`)) {
      return;
    }

    this.eliminandoFotoIds.add(producto.id);
    try {
      const imagenEliminada = await this.supabaseStorage.deleteProductImage(producto.foto);
      if (!imagenEliminada) {
        throw new Error('No se pudo eliminar la foto del almacenamiento de Supabase.');
      }

      const respuesta = await firstValueFrom(this.productoApi.updateProducto({
        ...producto,
        foto: '',
        categoriaIds: producto.categorias?.map((categoria: { id: number }) => categoria.id) ?? []
      }));
      if (respuesta.status !== '1') {
        throw new Error(respuesta.msg || 'No se pudo actualizar el producto.');
      }

      if (this.fotoAmpliada === producto.foto) {
        this.cerrarFoto();
      }
      producto.foto = '';
      this.toast.show('Foto eliminada exitosamente', 'success');
    } catch (error) {
      console.error('Error al eliminar la foto del producto:', error);
      this.toast.show('No se pudo eliminar la foto del producto', 'error');
    } finally {
      this.eliminandoFotoIds.delete(producto.id);
      this.cd.detectChanges();
    }
  }

  async compartirPorWhatsApp(producto: any) {
    const precio = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(Number(producto.precioventa) || 0);
    const informacionProducto = [
      `Producto: ${producto.nombre} ${precio}`
    ].join('\n');

    if (producto.foto && navigator.share && navigator.canShare) {
      try {
        const respuesta = await fetch(producto.foto);
        const imagen = await respuesta.blob();
        const extension = imagen.type.split('/')[1] || 'jpg';
        const archivo = new File([imagen], `producto-${producto.id}.${extension}`, {
          type: imagen.type
        });

        if (navigator.canShare({ files: [archivo] })) {
          await navigator.share({
            files: [archivo],
            text: informacionProducto,
            title: producto.nombre
          });
          return;
        }
      } catch {
        // Usa WhatsApp Web como alternativa si se cancela o no se puede adjuntar.
      }
    }

    const mensajeWhatsApp = producto.foto
      ? `${informacionProducto}\nFoto: ${producto.foto}`
      : `${informacionProducto}\nFoto: Sin foto`;
    const urlWhatsApp = `https://wa.me/?text=${encodeURIComponent(mensajeWhatsApp)}`;
    window.open(urlWhatsApp, '_blank', 'noopener,noreferrer');
  }

  redirigir(path: string){
    this.router.navigate([path]);
  }
}
