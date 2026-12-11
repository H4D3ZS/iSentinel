package com.example.vulnsource

import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Path

interface ApiService {
    // Seeded: objects requested by a client-supplied ID (indicator only)
    @GET("users/{userId}")
    suspend fun getUser(@Path("userId") userId: String): Any

    @DELETE("orders/{orderId}")
    suspend fun deleteOrder(@Path("orderId") orderId: String)

    // Trap: no object identifier in the path
    @GET("me/profile")
    suspend fun myProfile(): Any
}

class InvoiceClient(private val baseUrl: String) {
    // Seeded: path built from an ID with a string template
    fun invoiceUrl(invoiceId: String) = "$baseUrl/invoices/$invoiceId"

    // Trap: the collection, not a single object
    fun listUrl() = "$baseUrl/invoices"
}
